// はみがきマラソン CI テスト
// 1) 静的チェック（ファイル・manifest・SWの安全策・個人名ガード）
// 2) js/ の各モジュールを import して純粋ロジック・コントローラを検証し、特性テスト(golden)で分割前との同等性を確かめる
import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert";

const root = new URL("../", import.meta.url);
const MODULES = ["config","util","calibration","tracking","motion","session","records","storage","camera","audio","wakelock","brushing","calib-controller","ui/screens","ui/brush-view","ui/mouth-guide","ui/result-view","ui/history-view"];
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
const { guideFor, mouthSVG } = await import("../js/ui/mouth-guide.js");
await check("歯の図: 15ゾーンの対象歯・面。前歯の表だけ上下を同時に示す", () => {
  const expected = [
    ...["omote","ura","kamu"].flatMap(face => ["UR","UL","LL","LR"].map(part => [[part],face])),
    [["UF","LF"],"omote"], [["UF"],"ura"], [["LF"],"ura"],
  ];
  assert.equal(expected.length,ZONES.length);
  for(const [i,[parts,face]] of expected.entries()){
    const g=guideFor(ZONES[i]), svg=mouthSVG(g);
    const selected=[...svg.matchAll(/class="guide-tooth selected" data-part="(.*?)"/g)].map(m=>m[1]);
    assert.deepEqual(new Set(selected),new Set(parts));
    assert.equal(g.face,face);
    assert.equal(selected.length,parts.reduce((n,p)=>n+(p.endsWith("F")?4:3),0));
    assert.equal((svg.match(/class="guide-face"/g)||[]).length,selected.length);
    assert.equal((svg.match(/class="guide-arrow"/g)||[]).length,face==="kamu"?0:parts.length);
    assert.equal((svg.match(/class="guide-cross"/g)||[]).length,face==="kamu"?selected.length:0);
    assert.equal((svg.match(new RegExp('data-surface="'+face+'"',"g"))||[]).length,selected.length);
  }
});
const { COURSES, courseId, adventureFor, sceneSVG } = await import("../js/ui/adventure.js");
await check("一回の冒険: 3コース共通の15歩と4章、完走だけゴール・不明な選択は森", () => {
  assert.deepEqual(Object.keys(COURSES),["forest","ocean","space"]);
  assert.equal(courseId("__proto__"),"forest");
  assert.equal(courseId("not-a-course"),"forest");
  for (const id of Object.keys(COURSES)) {
    const chapters=ZONES.map((_,i)=>adventureFor(id,i).chapter);
    assert.deepEqual(chapters,[0,0,0,0,1,1,1,1,2,2,2,2,3,3,3]);
    assert.equal(new Set(ZONES.map((_,i)=>adventureFor(id,i).progress)).size,15);
    assert.equal(adventureFor(id,14).completed,false);
    assert.equal(adventureFor(id,14).chapter,3);
    assert.equal(adventureFor(id,14,true).chapter,4);
    assert.equal(adventureFor(id,14,true).progress,1);
    assert.equal(new Set([0,1,2,3,4].map(i=>sceneSVG(id,i))).size,5);
  }
  assert.equal(TOTAL_SEC,180);
});
const { STARS, UPGRADES, STELLAR_KEY, emptyStellar, validateStellar, livePoints, historyPoints, migrateHistory, flightPlan, creditSession, chooseStar, buyUpgrade, upgradeLevel, fullFlight, remaining, visitedCount, destinations, equipment, journeyTarget, reconcileClaims, difficulty, targetDistance, newGoal, nextFlight }=await import("../js/stellar.js");
const { createStellarStore }=await import("../js/stellar-store.js");
const starRecord=(opts={})=>({id:"2026-12-21T00:00:00Z",date:"2026-12-21",slot:"asa",realSec:180,effectiveSec:180,effectiveDistance:27,completed:true,timerOnly:false,...opts});
await check("宇宙: 新規の距離換算は実時間180秒までで速度・計測モードに依存せず、朝夜1件だけ",()=>{
  for(const distance of [0,0.1,27,1e6])for(const timerOnly of [true,false]){
    assert.equal(livePoints(starRecord({effectiveDistance:distance,timerOnly})),30);
    assert.equal(livePoints(starRecord({realSec:360,effectiveDistance:distance,timerOnly})),30);
  }
  assert.equal(livePoints(starRecord({realSec:90})),15);
  assert.equal(livePoints(starRecord({realSec:-1})),0);
  assert.equal(livePoints(starRecord({realSec:Infinity})),0);
  const empty=emptyStellar(), r=starRecord();
  const forest=creditSession(empty,r,flightPlan(empty,"forest"));
  assert.equal(forest.state.points,30);assert.equal(forest.outcome.flight,30);assert.equal(visitedCount(forest.state),0);assert.equal(visitedCount(forest.state,"forest"),1);
  const duplicate=creditSession(forest.state,{...r,id:"other"},flightPlan(forest.state,"space"));
  assert.equal(duplicate.state,forest.state);assert.equal(duplicate.outcome.duplicate,true);
  assert.equal(creditSession(forest.state,{...r,slot:"yoru"},flightPlan(forest.state,"space")).outcome.duplicate,true);
  const partial=creditSession(forest.state,starRecord({id:"new",slot:"yoru",realSec:90}),flightPlan(forest.state,"ocean"));
  assert.equal(partial.state.points,45);assert.equal(partial.outcome.flight,15);assert.equal(partial.state.routes['ocean-tidepool'],15);
});
await check("朝昼夜: 昼枠の差額・日最大90P・旧朝夜の保存値の保持",async()=>{
  const make=(slot,id,realSec=180)=>starRecord({slot,id,realSec});
  const morning=creditSession(emptyStellar(),make("asa","morning"),null).state;
  const old=creditSession(morning,make("yoru","night"),null).state;
  assert.deepEqual(validateStellar(old),old);
  const imported=await import("../js/records.js");
  const oldLunch=starRecord({id:"old-noon",slot:"asa"});
  assert.equal(imported.sanitizeSessions([oldLunch])[0].slot,"asa");
  const short=creditSession(old,make("hiru","lunch-1-short",18),flightPlan(old,"forest"));
  assert.equal(short.outcome.points,3);
  const full=creditSession(short.state,make("hiru","lunch-2-full"),flightPlan(short.state,"forest"));
  assert.equal(full.outcome.points,27);
  assert.equal(full.state.points,90);
  assert.deepEqual(full.state.claimCredits,{"2026-12-21/asa":30,"2026-12-21/yoru":30,"2026-12-21/hiru":30});
  assert.deepEqual(validateStellar(JSON.parse(JSON.stringify(full.state))),full.state);
  assert.equal(creditSession(full.state,make("hiru","repeat"),flightPlan(full.state,"space")).outcome.points,0);
  assert.equal(creditSession(old,make("hiru","morning"),null).outcome.points,0);
  assert.equal(creditSession(old,make("invalid","bad"),null).outcome.points,0);
  assert.equal(imported.sanitizeSessions([make("hiru","lunch-2-full")])[0].slot,"hiru");
  assert.equal(imported.mergeImported([oldLunch],[make("hiru","lunch-2-full")]).merged.find(x=>x.id==="lunch-2-full").slot,"hiru");
  assert.equal(migrateHistory(emptyStellar(),[oldLunch,make("hiru","lunch-2-full")]).starterPoints,60);
  assert.equal(reconcileClaims(short.state,[make("hiru","lunch-1-short",18),make("hiru","lunch-2-full")]).points,90);
});
await check("朝夜: 18秒3Pの後、180秒で差額27P。同じ枠で最大30P、再発行なし",()=>{
  const short=starRecord({id:"2026-12-29T10:00:00Z",date:"2026-12-29",slot:"yoru",realSec:18,effectiveSec:1,completed:false,effectiveDistance:.2});
  const full=starRecord({...short,id:"2026-12-29T10:03:10Z",realSec:180,effectiveSec:18,completed:false});
  const first=creditSession(emptyStellar(),short,flightPlan(emptyStellar(),"forest"));
  assert.equal(first.outcome.points,3);
  const second=creditSession(first.state,full,flightPlan(first.state,"forest"));
  assert.equal(second.outcome.points,27);assert.equal(second.state.points,30);
  assert.equal(second.state.routes["forest-stump"],30);
  assert.equal(creditSession(second.state,{...full,id:"later"},flightPlan(second.state,"space")).outcome.points,0);
  assert.equal(creditSession(second.state,{...short,id:"late-short"},null).outcome.points,0);
  assert.deepEqual(validateStellar(second.state),second.state);
  assert.equal(livePoints(starRecord({realSec:179.9})),30);
});
await check("旧版の3P/+0Pを保存記録から救済: 再起動・再計算で二重補填なし、道具や到着を維持",async()=>{
  const low=starRecord({id:"2026-12-29T10:00:00Z",date:"2026-12-29",slot:"yoru",realSec:18,effectiveSec:18,effectiveDistance:2.7,completed:false});
  const full=starRecord({...low,id:"2026-12-29T10:03:10Z",realSec:180,effectiveSec:20,completed:false});
  for (const legacy of [
    {...creditSession(emptyStellar(),low,flightPlan(emptyStellar(),"forest")).state,version:3},
    {...migrateHistory(emptyStellar(),[low]),version:3}
  ]){
    const m=new Map([[STELLAR_KEY,JSON.stringify(legacy)]]);
    const store=createStellarStore({getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)});
    const result=await store.initialize([low,full]);assert.equal(result.recovered,27);assert.equal(result.state.points,30);
    assert.deepEqual(result.state.routes,legacy.routes);assert.deepEqual(result.state.upgrades,legacy.upgrades);
    assert.equal((await store.initialize([low,full])).recovered,0);
    assert.equal((await store.award(full,flightPlan(result.state,"forest"))).outcome.points,0);
  }
  const partial=creditSession(emptyStellar(),low,null).state;
  const another=starRecord({id:"2026-12-28T10:00:00Z",date:"2026-12-28",slot:"yoru",realSec:180});
  const legacy={...creditSession(partial,another,null).state,version:3};
  const normalized=validateStellar(legacy);
  assert.equal(reconcileClaims(normalized,[low,full,another]).points,60);
  assert.equal(reconcileClaims(normalized,[full]).points,33,"過去の発行額が不明な場合は補填しない");
});
await check("宇宙: 旧距離のみ初回換算、日・朝夜ごと上限、同じ記録の再取り込みなし",()=>{
  assert.equal(historyPoints(starRecord({effectiveDistance:2.7})),3);
  assert.equal(historyPoints(starRecord({effectiveDistance:999,effectiveSec:60})),10);
  assert.equal(historyPoints(starRecord({timerOnly:true,effectiveDistance:0,effectiveSec:180})),30);
  const data=[starRecord({effectiveDistance:27}),starRecord({id:"again",effectiveDistance:999}),starRecord({id:"evening",slot:"yoru",effectiveDistance:undefined,totalDistance:9})];
  const first=migrateHistory(emptyStellar(),data);
  assert.equal(first.starterPoints,40);assert.equal(first.points,40);assert.equal(Object.keys(first.claims).length,2);
  assert.deepEqual(validateStellar(first),first);assert.equal(migrateHistory(first,data),first);
  const many=Array.from({length:10},(_,i)=>starRecord({id:"old"+i,date:"2026-12-"+String(i+1).padStart(2,"0")}));
  assert.equal(migrateHistory(emptyStellar(),many).points,120);
});
await check("宇宙: 星を選び、ポイントで装備購入して航続距離を伸ばす・到着は一度",()=>{
  let s=emptyStellar();
  const first=creditSession(s,starRecord(),flightPlan(s,"space"));
  assert.equal(first.outcome.arrived,true);assert.equal(first.outcome.applied,30);assert.equal(visitedCount(first.state),1);
  s=first.state;
  const pending=flightPlan(s,"space");
  s=buyUpgrade(s,"engine").state;assert.equal(s.points,5);assert.equal(fullFlight(s),36);
  assert.equal(buyUpgrade(s,"engine").state,s);assert.equal(buyUpgrade(s,"warp").state,s);
  s=chooseStar(s,"sirius").state;
  const second=creditSession(s,starRecord({slot:"yoru",id:"second"}),flightPlan(s,"space"));
  assert.equal(second.outcome.flight,36);assert.equal(remaining(second.state,"sirius"),24);assert.equal(second.outcome.arrived,false);
  assert.equal(creditSession(s,starRecord({slot:"yoru",id:"oldplan"}),pending).outcome.flight,30);
  s=chooseStar(second.state,"vega").state;assert.equal(remaining(s,"sirius"),24);
  s=chooseStar(s,"sirius").state;
  const third=creditSession(s,starRecord({date:"2026-12-22",id:"third"}),flightPlan(s,"space"));
  assert.equal(third.outcome.applied,24);assert.equal(third.outcome.arrived,true);assert.equal(visitedCount(third.state),2);
  const fourth=creditSession(third.state,starRecord({date:"2026-12-22",slot:"yoru",id:"fourth"}),flightPlan(third.state,"space"));
  assert.equal(fourth.outcome.arrived,false);assert.equal(fourth.outcome.applied,0);
  assert.deepEqual(validateStellar(fourth.state),fourth.state);
  assert.equal(validateStellar({...fourth.state,points:999999}),null);
  assert.equal(validateStellar({...fourth.state,upgrades:["engine","engine"]}),null); // 購入費を引いていない改変
  assert.equal(validateStellar({...fourth.state,routes:{...fourth.state.routes,proxima:31}}),null);
});
await check("宇宙: 3装備を同じ価格で繰り返し強化、複利加速・残高・旧版互換",()=>{
  let s=emptyStellar();
  for(let i=0;i<12;i++)s=creditSession(s,starRecord({id:"fund"+i,date:"2026-12-"+String(i+1).padStart(2,"0")}),null).state;
  assert.equal(s.points,360);
  for(const item of UPGRADES){
    for(let level=0;level<2;level++){
      const previous=s, before=fullFlight(s), predicted=nextFlight(s,item.id);
      s=buyUpgrade(s,item.id,level).state;
      assert.equal(previous.points-s.points,item.cost);
      assert.equal(upgradeLevel(s,item.id),level+1);
      assert.equal(fullFlight(s),predicted);assert(fullFlight(s)-before>=item.boost*30/100);
      assert.deepEqual(validateStellar(s),s);
      assert.equal(buyUpgrade(s,item.id,level).state,s);
    }
  }
  assert.equal(s.points,90);assert.equal(fullFlight(s),216);
  assert.equal(validateStellar({...s,version:1}),null);
  assert.equal(validateStellar({...s,points:s.points+1}),null);
  const old={...s,version:1,upgrades:["engine","sail","warp"],points:225};
  assert.deepEqual(validateStellar(old),{...old,version:5,claimCredits:{}});
  assert.equal(fullFlight(validateStellar(old)),80);
  const plan=flightPlan(chooseStar(s,"rigel").state,"space");
  s=buyUpgrade(s,"engine",2).state;
  assert.equal(fullFlight(s),260);
  const result=creditSession(s,starRecord({id:"inflight",date:"2026-12-20"}),plan);
  assert.equal(result.outcome.flight,216);
  assert.deepEqual(validateStellar(result.state),result.state);
});
await check("宇宙: 旧最大倍率を超える航路も保存、通常の30P/朝夜上限は維持",()=>{
  const history=Array.from({length:4},(_,i)=>starRecord({id:"old"+i,date:"2026-11-"+String(i+1).padStart(2,"0")}));
  let s=migrateHistory(emptyStellar(),history);
  assert.equal(s.points,120);
  s=buyUpgrade(s,"sail",0).state;
  s=buyUpgrade(s,"sail",1).state;
  s=buyUpgrade(s,"engine",0).state;
  s=chooseStar(s,"rigel").state;
  for(let i=0;i<4;i++){
    const rec=starRecord({id:"new"+i,date:"2026-12-"+String(i+1).padStart(2,"0"),realSec:360,effectiveDistance:999});
    let r=creditSession(s,rec,flightPlan(s,"space"));
    assert.equal(r.outcome.points,30);
    assert.equal(creditSession(r.state,{...rec,id:"copy"+i},flightPlan(r.state,"space")).outcome.duplicate,true);
    assert.deepEqual(validateStellar(r.state),r.state);
    s=buyUpgrade(r.state,"engine",i+1).state;
  }
  assert(s.routes.rigel>Math.floor(s.earned*2.2));
  assert.deepEqual(validateStellar(s),s);
});
await check("宇宙: v1の装備をLv.1で復元し、資金が足りても同じレベルへの同時購入は一度だけ",async()=>{
  let s=emptyStellar();
  for(let i=0;i<4;i++)s=creditSession(s,starRecord({id:"save"+i,date:"2026-11-"+String(i+1).padStart(2,"0")}),null).state;
  s=buyUpgrade(s,"engine",0).state;
  const old={...s,version:1};
  const m=new Map([[STELLAR_KEY,JSON.stringify(old)]]);
  const backend={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};
  const store=createStellarStore(backend);
  assert.deepEqual(store.read().state,{...s,claimCredits:{}});
  assert.equal(JSON.parse(m.get(STELLAR_KEY)).version,1);
  await Promise.all([store.buy("engine",1),store.buy("engine",1)]);
  assert.equal(store.read().state.points,70);
  assert.equal(upgradeLevel(store.read().state,"engine"),2);
  assert.equal(JSON.parse(m.get(STELLAR_KEY)).version,5);
  assert.equal((await store.buy("engine",2)).state.points,45);
  const saved=store.read().state;
  const freshMap=new Map(),fresh=createStellarStore({getItem:k=>freshMap.get(k)??null,setItem:(k,v)=>freshMap.set(k,v)});
  await fresh.restore(saved,[]);assert.deepEqual(fresh.read().state,saved);
  assert.equal(fullFlight(saved),51);
});
await check("宇宙: 保存・再読込・同時二重操作・破損・空端末バックアップ復元",async()=>{
  const m=new Map();
  const backend={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};
  const store=createStellarStore(backend);
  const r=starRecord(), p=flightPlan(emptyStellar(),"space");
  const both=await Promise.all([store.award(r,p),store.award(r,p)]);
  assert.equal(both.filter(x=>x.outcome.arrived).length,1);
  assert.equal(store.read().state.points,30);
  await Promise.all([store.buy("engine",0),store.buy("engine",0)]);
  const saved=createStellarStore(backend).read().state;
  assert.equal(saved.points,5);assert.equal(fullFlight(saved),36);assert.equal(visitedCount(saved),1);
  await store.restore(saved,[]);assert.deepEqual(store.read().state,saved);
  await store.restore(undefined,[starRecord({id:"old"})]);assert.deepEqual(store.read().state,saved);
  const other=new Map(), fresh=createStellarStore({getItem:k=>other.get(k)??null,setItem:(k,v)=>other.set(k,v)});
  await fresh.restore(saved,[]);assert.deepEqual(fresh.read().state,saved);
  m.set(STELLAR_KEY,"{invalid");
  const bad=await store.award(r,p);assert.equal(bad.blocked,true);assert.equal(m.get(STELLAR_KEY),"{invalid");
  assert.equal((await store.buy("sail",0)).blocked,true);
  const failing=createStellarStore({getItem:()=>null,setItem:()=>{throw Error("quota");}});
  const fail=await failing.award(r,p);assert.equal(fail.outcome.points,0);assert.equal(fail.blocked,true);
});
await check("3コース: 目的地・装備・道のりが独立、残高と朝夜の発行は共通",()=>{
  let s=emptyStellar();
  const rec=(id,date,slot="asa")=>starRecord({id,date,slot});
  for(const c of ["forest","ocean","space"]){assert.equal(destinations(c).length,9);assert.equal(equipment(c).length,3);assert.equal(fullFlight(s,c),30);}
  assert.equal(new Set(["forest","ocean","space"].flatMap(c=>destinations(c).map(d=>d.id))).size,27);
  assert.equal(new Set(["forest","ocean","space"].flatMap(c=>equipment(c).map(d=>d.id))).size,9);
  const first=creditSession(s,rec("forest1","2026-12-01"),flightPlan(s,"forest"));
  assert(first.outcome.arrived);s=first.state;assert.equal(s.points,30);assert.equal(s.routes["forest-stump"],30);
  assert.equal(creditSession(s,rec("ocean-duplicate","2026-12-01"),flightPlan(s,"ocean")).outcome.duplicate,true);
  s=buyUpgrade(s,"forest-compass",0).state;assert.equal(s.points,5);assert.equal(fullFlight(s,"forest"),36);assert.equal(fullFlight(s,"ocean"),30);assert.equal(fullFlight(s),30);
  s=chooseStar(s,"forest-bridge").state;
  const sea=creditSession(s,rec("sea1","2026-12-01","yoru"),flightPlan(s,"ocean"));assert.equal(sea.outcome.flight,30);assert(sea.outcome.arrived);s=sea.state;
  s=buyUpgrade(s,"ocean-compass",0).state;assert.equal(s.points,10);assert.equal(fullFlight(s,"ocean"),36);assert.equal(fullFlight(s,"forest"),36);
  s=chooseStar(s,"ocean-eelgrass").state;
  const walk=creditSession(s,rec("forest2","2026-12-02"),flightPlan(s,"forest"));assert.equal(walk.outcome.flight,36);assert.equal(walk.state.routes["forest-bridge"],36);s=walk.state;
  s=buyUpgrade(s,"forest-compass",1).state;assert.equal(s.points,15);assert.equal(fullFlight(s,"forest"),42);assert.equal(fullFlight(s,"ocean"),36);assert.equal(fullFlight(s),30);
  assert.equal(journeyTarget(s,"forest"),"forest-bridge");assert.equal(journeyTarget(s,"ocean"),"ocean-eelgrass");assert.equal(journeyTarget(s,"space"),"proxima");
  assert.deepEqual(validateStellar(s),s);
  assert.equal(validateStellar({...s,targets:{forest:"proxima",ocean:"ocean-tidepool"}}),null);
  assert.equal(validateStellar({...s,version:2}),null); // 旧版に存在しない道具や目印
  const stale=flightPlan(s,"ocean");
  s=chooseStar(s,"ocean-coral").state;
  const route=creditSession(s,rec("sea2","2026-12-02","yoru"),stale);
  assert.equal(route.state.routes["ocean-eelgrass"],36);assert.equal(route.state.routes["ocean-coral"],undefined);
  assert.equal(route.state.points,45);assert.deepEqual(validateStellar(route.state),route.state);
  const wrong=creditSession(route.state,rec("wrong","2026-12-03"),{course:"forest",target:"rigel",multiplier:1});
  assert.equal(wrong.outcome.target,"forest-bridge");assert.equal(wrong.state.routes.rigel,undefined);
});
await check("3コース: v2の宇宙のLv.2・残高・到着・claimをそのまま移行、森海は初期状態",()=>{
  let s=emptyStellar();
  for(let i=0;i<3;i++)s=creditSession(s,starRecord({id:"v2"+i,date:"2026-12-"+String(i+1).padStart(2,"0")}),flightPlan(s,"space")).state;
  s=buyUpgrade(s,"engine",0).state;s=buyUpgrade(s,"engine",1).state;
  const {targets,...legacy}=s;legacy.version=2;
  assert.equal(legacy.points,40);assert.equal(legacy.routes.proxima,30);assert.equal(fullFlight(legacy),43);
  const next=validateStellar(legacy);assert.deepEqual(next,{...s,claimCredits:{}});
  assert.equal(visitedCount(next,"forest"),0);assert.equal(visitedCount(next,"ocean"),0);
  assert.equal(fullFlight(next,"forest"),30);assert.equal(fullFlight(next,"ocean"),30);
});

await check("3コースの難易度: 最初の2地点は同じ距離、後半は海1.5倍・宇宙2.5倍。装備の加速曲線",()=>{
  const state=emptyStellar(), f=equipment("forest")[0].id, o=equipment("ocean")[0].id, sp=equipment("space")[0].id;
  const speeds={forest:[],ocean:[],space:[]};
  for(let n=0;n<=5;n++){
    const test={...state,upgrades:[...Array(n).fill(f),...Array(n).fill(o),...Array(n).fill(sp)]};
    for(const c of Object.keys(speeds))speeds[c].push(fullFlight(test,c));
  }
  assert.deepEqual(speeds.forest,[30,36,42,48,54,60]);
  assert.deepEqual(speeds.ocean,[30,36,42,49,58,67]);
  assert.deepEqual(speeds.space,[30,36,43,51,62,74]);
  assert.equal(difficulty("forest").stars,1);assert.equal(difficulty("ocean").stars,2);assert.equal(difficulty("space").stars,3);
  assert.deepEqual(["forest","ocean","space"].map(c=>newGoal(destinations(c)[0].id)),[30,30,30]);
  assert.deepEqual(["forest","ocean","space"].map(c=>newGoal(destinations(c)[8].id)),[300,450,750]);
  assert.equal(livePoints(starRecord()),30);
});
await check("v4移行: 始めた遠い旅のゴール・到着・残高・レベル・既発行枠を絶対に失わない",()=>{
  const v4={...emptyStellar(),version:4,points:90,earned:120,migrated:true,upgrades:[],routes:{altair:85,"ocean-shellbay":15,rigel:10},claims:{"2026-12-01/asa":"a","2026-12-01/yoru":"b","2026-12-02/asa":"c","2026-12-02/yoru":"d"},claimCredits:{"2026-12-01/asa":30,"2026-12-01/yoru":30,"2026-12-02/asa":30,"2026-12-02/yoru":30}};
  // 30Pの支出はしていないので残高120P。
  v4.points=120;
  const next=validateStellar(v4);assert(next);assert.equal(next.version,5);
  assert.deepEqual(next.routes,v4.routes);assert.deepEqual(next.claimCredits,v4.claimCredits);assert.equal(next.points,v4.points);
  assert.equal(remaining(next,"altair"),0);assert.equal(remaining(next,"ocean-shellbay"),70);
  assert.equal(remaining(next,"rigel"),290);assert.equal(targetDistance(next,"vega"),250);
  assert.deepEqual(validateStellar(next),next);
  assert.equal(validateStellar({...next,legacyGoals:{...next.legacyGoals,vega:100}}),null,"未着手の旅を旧ゴールに戻さない");
  assert.equal(creditSession(next,starRecord({id:"later",date:"2026-12-02",slot:"yoru"}),flightPlan(next,"space")).outcome.points,0);
});
const { localDateStr, addDays } = await import("../js/util.js");
const { marathonTotal, milestoneReachedDates, streakDays, sanitizeSessions, mergeImported, crossedMilestones, buildBackup, parseBackup, validCalibration } = await import("../js/records.js");
const { classifySegment, findBlob, faceRoi, softColorScore, createTrackerState, trackFrame } = await import("../js/tracking.js");
const { createMotionState, stepMotion } = await import("../js/motion.js");
const { createSession, accrue, rollZones, advanceSession, buildSessionRecord } = await import("../js/session.js");
const { createStorage } = await import("../js/storage.js");
const { createBrushingController } = await import("../js/brushing.js");
const { createCalibController } = await import("../js/calib-controller.js");
const { defaultCalib, makeCalib: makeCalibReal } = await import("../js/calibration.js");
const { renderFrame } = await import("./scenarios.mjs");
await check("色フォールバック用の下限フロア（2026-12-24 報告が起源）", () => {
  const dull = makeCalibReal([345, 0.3, 0.6], 200, null, "2026-12-24T00:00:00Z");
  assert.ok(dull.sMin >= 0.4); assert.ok(dull.vMin >= 0.3);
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
  const withStellar=buildBackup({sessions:[],calibration:null,stellar:emptyStellar()},"t");
  assert.equal(withStellar.version,2);assert.deepEqual(parseBackup(withStellar).stellar,emptyStellar());
  assert.equal(parseBackup(b).stellar,undefined);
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

// ---- hybrid tracking (Issue #32) ----
function fillSolid(rgb) {
  const d = new Uint8ClampedArray(160 * 120 * 4);
  for (let i = 0; i < d.length; i += 4) { d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = 255; }
  return d;
}
function putRect(d, cx, cy, w, h, rgb) {
  const x0 = Math.round(cx - w / 2), y0 = Math.round(cy - h / 2);
  for (let y = Math.max(0, y0); y < Math.min(120, y0 + h); y++) {
    for (let x = Math.max(0, x0); x < Math.min(160, x0 + w); x++) {
      const i = (y * 160 + x) * 4; d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = 255;
    }
  }
}
await check("faceRoi: 楕円寸法と不正 faceWidthPx 防御", () => {
  const r = faceRoi(160, 120, 150);
  assert.ok(Math.abs(r.cx - 80) < 1e-6 && Math.abs(r.cy - 60) < 1e-6);
  assert.ok(r.rx > 45 && r.ry > 45 && Number.isFinite(r.invRx2) && Number.isFinite(r.invRy2));
  for (const bad of [0, -10, NaN, Infinity, "x", undefined]) {
    const fb = faceRoi(160, 120, bad);
    assert.equal(fb.rx, r.rx, "不正値時はデフォルト幅へフォールバック: " + bad);
    assert.ok(Number.isFinite(fb.invRx2) && Number.isFinite(fb.invRy2));
  }
  const tiny = faceRoi(160, 120, 1);
  const clamped = faceRoi(160, 120, 40);
  assert.equal(tiny.rx, clamped.rx, "極小値は 40px へクランプ");
});
await check("softColorScore: 無彩色は0・低彩度ピンクは高スコア・口色は中程度", () => {
  const cal = { h: 345, s: 0.30, v: 0.65, hTol: 25 };
  assert.equal(softColorScore(128, 128, 128, cal), 0);
  assert.equal(softColorScore(0, 0, 0, cal), 0);
  const dull = softColorScore(166, 116, 129, cal); // h≈345, s≈0.30, v≈0.65
  const mouth = softColorScore(153, 78, 72, cal); // 赤み（口・唇相当）
  assert.ok(dull > 0.9, "dull=" + dull);
  assert.ok(mouth > 0.1 && mouth < 0.45, "mouth=" + mouth);
});
await check("trackFrame: 低彩度(s=0.30)を動きで検出・ROI外外乱を無視・非推移統合で連鎖防止", () => {
  const dullCal = { ...CAL, h: 345, s: 0.30, v: 0.65, sMin: 0.4, vMin: 0.3, hTol: 25 };
  const dullRgb = [166, 116, 129];
  const bg = [205, 178, 156];
  const st = createTrackerState();
  const f0 = fillSolid(bg); putRect(f0, 74, 60, 12, 6, dullRgb);
  assert.equal(findBlob(f0, 160, 120, dullCal, null), null, "色のみは低彩度で検出不可");
  assert.equal(trackFrame(f0, 160, 120, dullCal, null, st, { now: 0 }), null);
  // 2フレーム目でブラシが少し動き、ROI外（左上・右端）に巨大な動きがある
  const f1 = fillSolid(bg); putRect(f1, 80, 60, 12, 6, dullRgb);
  putRect(f1, 10, 20, 18, 30, [20, 30, 80]);
  putRect(f1, 150, 100, 18, 30, [20, 30, 80]);
  const b = trackFrame(f1, 160, 120, dullCal, null, st, { now: 33 });
  assert.ok(b && b.source === "motion" && Math.abs(b.x / 2 - 77) < 3, JSON.stringify(b));

  // 非推移クラスタリング: 横一列に 12px 間隔で小片を並べても全体が 1 塊へ連鎖結合しない
  const stChain = createTrackerState();
  const c0 = fillSolid([120, 120, 120]);
  trackFrame(c0, 160, 120, dullCal, null, stChain, { now: 0 });
  const c1 = fillSolid([120, 120, 120]);
  for (const x of [48, 60, 72, 84, 96, 108]) putRect(c1, x, 60, 4, 3, [200, 200, 200]);
  const cb = trackFrame(c1, 160, 120, dullCal, null, stChain, { now: 33 });
  assert.ok(cb && cb.pixels < 120, "連鎖結合せずサイズ上限内: " + JSON.stringify(cb));
});
await check("trackFrame: 消失ゴースト解除・全体照明変化ガード・静止保持(高コントラスト背景/弱色TTL)", () => {
  const dullCal = { ...CAL, h: 345, s: 0.30, v: 0.65, sMin: 0.4, vMin: 0.3, hTol: 25 };
  const dullRgb = [166, 116, 129];
  const bg = [95, 95, 100];
  const st = createTrackerState();
  const f0 = fillSolid(bg); putRect(f0, 76, 60, 12, 6, dullRgb);
  trackFrame(f0, 160, 120, dullCal, null, st, { now: 0 });
  const f1 = fillSolid(bg); putRect(f1, 82, 60, 12, 6, dullRgb);
  const moved = trackFrame(f1, 160, 120, dullCal, null, st, { now: 33 });
  assert.ok(moved && moved.source === "motion");
  // 登録されたくすんだピンクは移動直後＋高コントラスト背景で静止 5 秒でも保持される
  const held1 = trackFrame(f1, 160, 120, dullCal, null, st, { now: 5000 });
  assert.ok(held1 && held1.source === "hold", "登録色はTTL後も保持: " + JSON.stringify(held1));
  // マーカーが消失するとゴースト解除で即 null（永久張り付きなし）
  const vanished = trackFrame(fillSolid(bg), 160, 120, dullCal, null, st, { now: 5033 });
  assert.equal(vanished, null);
  assert.equal(st.lastBlob, null);

  // 弱色（未登録・竹色相当）は 3.5s 以内は保持し、TTL 超過で失効
  const bamboo = [178, 156, 121];
  const stWeak = createTrackerState();
  const w0 = fillSolid([110, 110, 110]); putRect(w0, 76, 60, 12, 6, bamboo);
  trackFrame(w0, 160, 120, dullCal, null, stWeak, { now: 0 });
  const w1 = fillSolid([110, 110, 110]); putRect(w1, 82, 60, 12, 6, bamboo);
  assert.ok(trackFrame(w1, 160, 120, dullCal, null, stWeak, { now: 33 }));
  assert.equal(trackFrame(w1, 160, 120, dullCal, null, stWeak, { now: 1000 })?.source, "hold");
  assert.equal(trackFrame(w1, 160, 120, dullCal, null, stWeak, { now: 5000 }), null, "弱色はTTL超過で失効");

  // 全体照明変化（ROI 内 45% 超変化）はパッチ保持を使わず null
  const stLight = createTrackerState();
  const l0 = fillSolid([100, 100, 100]); putRect(l0, 76, 60, 12, 6, dullRgb);
  trackFrame(l0, 160, 120, dullCal, null, stLight, { now: 0 });
  const l1 = fillSolid([100, 100, 100]); putRect(l1, 82, 60, 12, 6, dullRgb);
  assert.ok(trackFrame(l1, 160, 120, dullCal, null, stLight, { now: 33 }));
  const l2 = fillSolid([160, 160, 160]); putRect(l2, 82, 60, 12, 6, dullRgb);
  assert.equal(trackFrame(l2, 160, 120, dullCal, null, stLight, { now: 66 }), null);
  assert.equal(stLight.lastBlob, null);
});
await check("trackFrame: ROI内競合動きでロック済みくすんだブラシが頭・頬エッジに勝つ", () => {
  const dullCal = { ...CAL, h: 345, s: 0.30, v: 0.65, sMin: 0.4, vMin: 0.3, hTol: 25 };
  const dullRgb = [166, 116, 129];
  const bg = [205, 178, 156];
  const st = createTrackerState();
  const f0 = fillSolid(bg); putRect(f0, 74, 60, 12, 6, dullRgb); putRect(f0, 108, 44, 14, 10, [65, 55, 50]);
  trackFrame(f0, 160, 120, dullCal, null, st, { now: 0 });
  const f1 = fillSolid(bg); putRect(f1, 78, 60, 12, 6, dullRgb); putRect(f1, 102, 44, 14, 10, [65, 55, 50]);
  const b1 = trackFrame(f1, 160, 120, dullCal, null, st, { now: 33 });
  assert.ok(b1 && Math.abs(b1.x / 2 - 76) < 4, "初回競合でブラシを選択: " + JSON.stringify(b1));
  const hint = { x: b1.x / dullCal.faceWidthPx, y: b1.y / dullCal.faceWidthPx };
  const f2 = fillSolid(bg); putRect(f2, 82, 60, 12, 6, dullRgb); putRect(f2, 108, 44, 14, 10, [65, 55, 50]);
  const b2 = trackFrame(f2, 160, 120, dullCal, hint, st, { now: 66 });
  assert.ok(b2 && Math.abs(b2.x / 2 - 80) < 4, "継続競合でもロック維持: " + JSON.stringify(b2));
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
await check("stepMotion: 映像が1秒超止まると frozen・不適切・青点非表示・復帰時に追跡状態をリセット", () => {
  const ms = createMotionState(0), zs = freshStats();
  driveMotion(ms, zs, sweep(0, 2000, 7.5, 3));
  assert.ok(ms.tracker.prevRgb !== null && ms.tracker.lastBlob !== null);
  const r = driveMotion(ms, zs, [{ t: 2100, vt: 1.9, marker: null }, { t: 3200, vt: 1.9, marker: null }]);
  assert.equal(r[1].status, "frozen"); assert.equal(r[1].appropriate, false); assert.equal(r[1].dot.op, "hide");
  assert.equal(ms.tracker.prevRgb, null, "フリーズ時に prevRgb をリセット");
  assert.equal(ms.tracker.lastBlob, null, "フリーズ時に lastBlob をリセット");
  assert.equal(ms.tracker.holdStartedTs, null, "フリーズ時に holdStartedTs をリセット");
  // フリーズ復帰フレーム: 古い lastBlob を保持せず新しい映像から再初期化される
  const rec = driveMotion(ms, zs, [{ t: 3250, vt: 2.0, marker: { x: 80, y: 60, w: 12, h: 6 } }])[0];
  assert.notEqual(rec.status, "frozen");
  assert.equal(rec.blob?.source, "color", "復帰初回は色フォールバックで再初期化");
  assert.ok(ms.tracker.prevRgb !== null);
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

await check("session: 11時・15時と日付境界の開始時刻を固定",()=>{
  const build=(start,end)=>buildSessionRecord(createSession({timerOnly:true,cal:CAL,now:0,startDate:new Date(start)}),
    {realSec:180,nowDate:new Date(end)});
  for(const [start,end,slot,date] of [
    ["2026-12-21T10:59:00+09:00","2026-12-21T11:02:00+09:00","asa","2026-12-21"],
    ["2026-12-21T11:00:00+09:00","2026-12-21T11:03:00+09:00","hiru","2026-12-21"],
    ["2026-12-21T14:59:00+09:00","2026-12-21T15:02:00+09:00","hiru","2026-12-21"],
    ["2026-12-21T15:00:00+09:00","2026-12-21T15:03:00+09:00","yoru","2026-12-21"],
    ["2026-12-21T23:59:00+09:00","2026-12-22T00:02:00+09:00","yoru","2026-12-21"],
  ]){
    const r=build(start,end);assert.equal(r.slot,slot);assert.equal(r.date,date);assert.equal(r.id,new Date(end).toISOString());
  }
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
await check("brushing: キャンセルはカメラ準備中・計測中・タイマー中すべて記録なし", async()=>{
  const a=makeBrushing(); const pending=a.ctl.start(false);a.ctl.cancel();
  a.cam.pending[0].resolve(stream("late"));await pending;
  assert.deepEqual(a.cam.log.stopped,["late"]);assert.equal(a.cam.log.attach.length,0);
  for(const timerOnly of [false,true]){
    const b=makeBrushing();const start=b.ctl.start(timerOnly);
    if(!timerOnly)b.cam.pending[0].resolve(stream("active"));await start;
    for(let i=0;i<400;i++)b.frame(50);b.ctl.cancel();b.ctl.cancel();
    assert.equal(b.ctl.state,"idle");assert.equal(b.log.cancelled,1);
    assert.equal(b.log.results.length,0);assert.equal(b.log.released,1);
    assert.equal(b.mem.get("hamigaki-sessions-v1"),undefined);assert.equal(b.rafs.size,0);
    if(!timerOnly)assert.deepEqual(b.cam.log.stopped,["active"]);
    await b.ctl.start(true);for(let i=0;i<4000&&b.ctl.state!=="idle";i++)b.frame(50);
    assert.equal(b.log.results.length,1);assert.equal(livePoints(b.log.results[0]),30);
  }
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
