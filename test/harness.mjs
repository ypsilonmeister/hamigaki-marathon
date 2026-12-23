// 特性テスト用ハーネス: DOM・時計・音声・カメラのスタブと、シナリオの駆動
import { createHash } from "node:crypto";
import { renderFrame, FIXED_ISO } from "./scenarios.mjs";

const realSetImmediate = setImmediate;
export const flush = async () => { for (let i = 0; i < 3; i++) await new Promise((r) => realSetImmediate(r)); };

let currentRec = null;
class FakeAudioContext {
  constructor() { this.currentTime = 0; this.state = "running"; this.destination = {}; }
  createOscillator() {
    return { frequency: { value: 0 }, type: "", connect() {}, stop() {},
      start() { currentRec.events.push({ frame: currentRec.frame, ev: "beep", f: this.frequency.value }); } };
  }
  createGain() { return { gain: { value: 0 }, connect() {} }; }
  resume() {}
}
class FakeUtterance { constructor(text) { this.text = text; } }

export function createEnv(scenario) {
  const rec = { events: [], gid: 0, frame: -1, stops: 0, snap: null };
  currentRec = rec;
  const env = { now: 0, rafCb: null, marker: null, rec, els: new Map(), store: new Map() };

  function makeEl(sel) {
    const classes = new Set();
    const el = {
      _sel: sel, children: [], style: {}, dataset: {}, hidden: false, textContent: "", innerHTML: "", value: "150",
      currentTime: 0, videoWidth: 0, videoHeight: 0, srcObject: null, _h: {}, _q: new Map(), className: "", id: "",
      classList: {
        add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c),
        toggle: (c, f) => { const on = f === undefined ? !classes.has(c) : !!f; if (on) classes.add(c); else classes.delete(c); return on; },
      },
      _classes: classes,
      addEventListener(t, fn) { (el._h[t] = el._h[t] || []).push(fn); },
      appendChild(c) { el.children.push(c); return c; },
      querySelector(s) { if (!el._q.has(s)) el._q.set(s, makeEl(sel + " " + s)); return el._q.get(s); },
      getContext() {
        if (sel === "#track-canvas") return { drawImage() {}, getImageData() { rec.gid++; return { data: renderFrame(env.marker) }; } };
        return { drawImage() {}, getImageData() { return { data: new Uint8ClampedArray(4) }; } };
      },
      click() {},
    };
    return el;
  }
  const document = {
    querySelector(sel) { if (!env.els.has(sel)) env.els.set(sel, makeEl(sel)); return env.els.get(sel); },
    querySelectorAll() { return []; },
    createElement() { return makeEl("created"); },
  };
  const FD = class extends Date {
    constructor(...a) { if (a.length) super(...a); else super(FIXED_ISO); }
    static now() { return new Date(FIXED_ISO).getTime(); }
  };
  const stream = { getTracks: () => [{ stop() { rec.stops++; } }] };
  const speechSynthesis = { cancel() {}, speak(u) { rec.events.push({ frame: rec.frame, ev: "speak", text: u.text }); } };
  const globals = {
    document, Date: FD,
    localStorage: { getItem: (k) => (env.store.has(k) ? env.store.get(k) : null), setItem: (k, v) => env.store.set(k, String(v)), removeItem: (k) => env.store.delete(k) },
    navigator: { mediaDevices: { getUserMedia: async () => stream } },
    location: { href: "" }, speechSynthesis, SpeechSynthesisUtterance: FakeUtterance, AudioContext: FakeAudioContext,
    requestAnimationFrame: (cb) => { env.rafCb = cb; return 1; },
    cancelAnimationFrame: () => { env.rafCb = null; if (globals.__onCancelRaf) globals.__onCancelRaf(); },
    performance: { now: () => env.now },
    setTimeout: (fn, ms) => { rec.events.push({ frame: rec.frame, ev: "timeout", ms }); return 0; },
    clearTimeout() {}, alert() {}, console, URL, Blob: class {},
  };
  env.globals = globals;
  return env;
}

const ZONE_N = 14;
function observeDom(env, obsFn, prevDefaults) {
  const q = (s) => env.globals.document.querySelector(s);
  const o = obsFn();
  const v = {};
  if (o) { v.status = o.status; v.appropriate = o.appropriate; }
  const dot = q("#blob-dot"), ban = q("#paused-banner");
  v.dotHidden = dot.hidden; v.dotLeft = dot.style.left ?? null; v.dotTop = dot.style.top ?? null;
  v.bannerHidden = ban.hidden; v.bannerText = ban.textContent;
  v.timeLeft = q("#time-left").textContent; v.zoneLabel = q("#zone-label").textContent;
  v.ring = q("#ring-fg").style.strokeDashoffset ?? null; v.live = q("#live-stats").textContent;
  const zones = [];
  for (let i = 0; i < ZONE_N; i++) {
    const el = q("#zone-" + i);
    zones.push([el.querySelector(".fill").style.transform ?? null, el._classes.has("active"), el._classes.has("done")]);
  }
  v.zones = zones; v.gid = env.rec.gid;
  return v;
}

// adapter: { start(timerOnly) -> Promise, finish() -> void|Promise, obs() -> {status, appropriate}|null, snapshot() , lastTrackKey }
export async function runScenario(sc, env, adapter) {
  env.now = 0;
  await adapter.start(sc.timerOnly);
  await flush();
  const trace = [];
  let prev = null;
  for (let i = 0; i < sc.frames.length; i++) {
    const f = sc.frames[i];
    env.now = f.t; env.rec.frame = i; env.marker = f.marker;
    env.globals.document.querySelector("#brush-video").currentTime = f.videoTime;
    const cb = env.rafCb; env.rafCb = null;
    if (!cb) break;
    cb(f.t);
    const v = observeDom(env, adapter.obs);
    const key = JSON.stringify(v);
    if (key !== prev) { trace.push({ frame: i, t: f.t, ...v }); prev = key; }
    if (sc.finishAt === i) { await adapter.finish(); await flush(); }
  }
  const sessions = JSON.parse(env.store.get("hamigaki-sessions-v1") || "[]");
  const track = JSON.parse(env.store.get("hamigaki-last-track-v1") || "null");
  return {
    scenario: sc.id, traceHash: createHash("sha256").update(JSON.stringify(trace)).digest("hex"), traceLength: trace.length,
    coarseTrace: coarse(trace), snapshot: env.rec.snap, record: sessions[sessions.length - 1] ?? null, sessionCount: sessions.length,
    lastTrack: track, events: env.rec.events, getImageDataCalls: env.rec.gid, streamStops: env.rec.stops,
  };
}

// 診断用の粗いトレース（判定・青点・バナー・ゾーン名が変わったフレームだけ）。全体の一致は traceHash で見る
function coarse(trace) {
  const out = []; let prev = null;
  for (const e of trace) {
    const k = JSON.stringify([e.status, e.appropriate, e.dotHidden, e.dotLeft === null ? null : "p", e.bannerHidden, e.bannerText, e.zoneLabel]);
    if (k !== prev) { out.push({ frame: e.frame, t: e.t, status: e.status, appropriate: e.appropriate, dotHidden: e.dotHidden, dotLeft: e.dotLeft, dotTop: e.dotTop, bannerHidden: e.bannerHidden, bannerText: e.bannerText, zoneLabel: e.zoneLabel, timeLeft: e.timeLeft }); prev = k; }
  }
  return out;
}
