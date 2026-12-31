// Optional integration test: NODE_PATH=... CHROMIUM_EXECUTABLE=... node test/stellar-browser.cjs
// Exercises the real UI/controller and storage. Only the test browser's clock is advanced.
const {chromium}=require("playwright");
const {createServer}=require("node:http");
const {readFile,mkdir}=require("node:fs/promises");
const path=require("node:path");
const assert=require("node:assert/strict");
const root=path.resolve(__dirname,".."), captures=process.env.SCREENSHOT_DIR;
const key="hamigaki-stellar-v1", hk="hamigaki-sessions-v1";
(async()=>{
  const server=createServer(async(req,res)=>{
    try{
      let pathname=new URL(req.url,"http://localhost").pathname;
      if(pathname==="/seed-cache.html"){res.setHeader("content-type","text/html");res.end("<!doctype html><title>cache test</title>");return;}
      if(pathname==="/")pathname="/index.html";
      const file=path.resolve(root,"."+pathname);
      if(!file.startsWith(root+path.sep))throw Error("outside root");
      const data=await readFile(file);
      res.setHeader("content-type",({".html":"text/html;charset=utf-8",".css":"text/css",".js":"text/javascript",".svg":"image/svg+xml",".mp3":"audio/mpeg",".png":"image/png",".webmanifest":"application/manifest+json"})[path.extname(file)]||"application/octet-stream");
      res.end(data);
    }catch{res.writeHead(404).end();}
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const url="http://127.0.0.1:"+server.address().port+"/";
  let browser;
  try{
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:["--no-sandbox","--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream"]});
    if(captures)await mkdir(captures,{recursive:true});
    const errors=[];
    const capture=async(p,name)=>{if(captures)await p.screenshot({path:path.join(captures,name+".png")});};
    const context=async(opts={})=>browser.newContext({viewport:{width:390,height:844},timezoneId:"Asia/Tokyo",reducedMotion:"reduce",acceptDownloads:true,...opts});
    async function init(ctx){
      const p=await ctx.newPage();p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>d.accept());
      await p.addInitScript(()=>{
        navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException("Denied","NotAllowedError");};
        const RealDate=Date;let wall=RealDate.parse("2026-12-27T07:00:00+09:00"), ts=performance.now(), nextId=1;
        Date=class extends RealDate{constructor(...args){super(...(args.length?args:[wall]));}static now(){return wall;}};
        const frames=new Map();
        window.requestAnimationFrame=cb=>{const id=nextId++;frames.set(id,cb);return id;};
        window.cancelAnimationFrame=id=>frames.delete(id);
        Object.defineProperty(performance,"now",{value:()=>ts});
        window.setDay=s=>{wall=RealDate.parse(s);};
        window.advanceBrush=seconds=>{for(let i=0;i<seconds*20;i++){ts+=50;wall+=50;const q=[...frames.values()];frames.clear();for(const fn of q)fn(ts);}};
      });
      return p;
    }
    const state=p=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    const waitPoints=(p,points)=>p.waitForFunction(({k,points})=>JSON.parse(localStorage.getItem(k)||"null")?.points===points,{k:key,points},{polling:50});
    async function start(p,{course="space",camera=false,when,seconds=180.25}={}){
      if(when)await p.evaluate(s=>window.setDay(s),when);
      await p.locator(`label:has(input[value="${course}"])`).click();
      await p.locator(camera?"#btn-start":"#btn-timer-mode").dispatchEvent("click");
      await p.waitForSelector("#screen-brush.active");
      // allow rejection to enter the timer fallback before advancing its frames
      await p.evaluate(()=>window.advanceBrush(.25));
      assert.equal(await p.locator("#brush-camera").isHidden(),true);
      await p.evaluate(s=>window.advanceBrush(s),seconds-.25);
      if(seconds<180)await p.locator("#btn-finish-early").dispatchEvent("click");
      await p.waitForSelector("#screen-result.active");
      await p.waitForSelector("#stellar-result .stellar-result-panel");
      const record=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).at(-1),hk);
      assert.equal(record.completed,seconds>=180);
      assert.equal(record.timerOnly,true);
      if(seconds>=180)assert.equal(record.effectiveSec,180);
      return record;
    }
    async function back(p){await p.locator("#btn-stellar-back").click();await p.waitForSelector("#screen-start.active");}
    async function cockpit(p,fromResult=false,course="space"){await p.locator(fromResult?"#btn-result-stellar":"#btn-stellar").click();await p.waitForSelector("#screen-stellar.active");const tab=p.locator(`button[data-course-map="${course}"]`);if(await tab.getAttribute("aria-pressed")!=="true")await tab.click();}
    async function toStart(p){await p.locator("#screen-result .nav-start").click();await p.waitForSelector("#screen-start.active");}

    // Simulate an old cache and verify that the upgraded worker cleans only
    // its own prefix and prepares every new game module for offline use.
    const ctx=await context(), page=await init(ctx);
    await page.goto(url+"seed-cache.html");
    await page.evaluate(async()=>{await caches.open("hamigaki-v15");await caches.open("unrelated-check");});
    await page.goto(url);
    await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
    await page.waitForFunction(async()=>{const k=await caches.keys();return k.includes("hamigaki-v19")&&!k.includes("hamigaki-v15")&&k.includes("unrelated-check");},undefined,{polling:50});
    assert(await page.evaluate(async()=>Boolean(await caches.match("./js/stellar.js"))&&Boolean(await caches.match("./js/ui/stellar-view.js"))));
    await cockpit(page);
    assert.equal(await page.locator("[data-star-card]").count(),9);
    assert((await page.locator(".difficulty-badge").textContent()).includes("むずかしい"));
    assert((await page.locator('[data-star-card="rigel"] .stellar-card-distance').textContent()).includes("750"));
    assert.equal(await page.locator("[data-upgrade-card]").count(),3);
    assert(await page.locator('[data-star-card="sirius"] a').getAttribute("href").then(h=>h.startsWith("https://science.nasa.gov/")));
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await capture(page,"stellar-phone-before");
    await back(page);
    assert.equal(await page.locator("input[name=adventure-course]:checked").inputValue(),"space");
    await start(page);
    await waitPoints(page,30);
    let v=await state(page); assert.equal(v.routes.proxima,30);
    assert(await page.locator("#stellar-result").textContent().then(t=>t.includes("プロキシマ")&&t.includes("とうちゃく")));
    await capture(page,"stellar-phone-proxima-arrival");
    await cockpit(page,true);
    await page.locator('button[data-upgrade="engine"]').click();
    await waitPoints(page,5);
    assert(await page.locator('button[data-upgrade="engine"]').isDisabled());
    assert.equal((await state(page)).upgrades.length,1);
    await page.locator('button[data-target="sirius"]').click();
    await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).target==="sirius",key,{polling:50});
    assert(await page.locator(".stellar-range").textContent().then(t=>t.includes("30")&&t.includes("36")));
    await page.locator(".stellar-hero").scrollIntoViewIfNeeded();
    await capture(page,"stellar-phone-upgraded");
    await back(page);
    // Same morning: neither extra points nor any new flight.
    await start(page,{when:"2026-12-27T09:00:00+09:00"});
    await waitPoints(page,5);
    assert.equal((await state(page)).routes.sirius,undefined);
    assert(await page.locator("#stellar-result").textContent().then(t=>t.includes("もう記録してある")));
    await toStart(page);
    // Evening: camera denied, the exact same 3 minutes grant 30P and a 36-unit flight.
    await start(page,{when:"2026-12-27T19:00:00+09:00",camera:true});
    await waitPoints(page,35);
    assert.equal((await state(page)).routes.sirius,36);
    assert(await page.locator("#stellar-result").textContent().then(t=>t.includes("36")&&t.includes("24")));
    await capture(page,"stellar-phone-36-flight");
    await toStart(page);
    await start(page,{when:"2026-12-28T07:00:00+09:00"});
    await waitPoints(page,65);
    v=await state(page);assert.equal(v.routes.sirius,60);assert.equal(v.routes.proxima,30);
    assert(await page.locator("#stellar-result").textContent().then(t=>t.includes("シリウス")&&t.includes("とうちゃく")));
    await capture(page,"stellar-phone-sirius-arrival");
    await cockpit(page,true);
    await page.locator('button[data-upgrade="sail"]').click();await waitPoints(page,20);
    await page.locator('button[data-target="altair"]').click();
    await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).target==="altair",key,{polling:50});
    assert(await page.locator(".stellar-range").textContent().then(t=>t.includes("50")));
    assert.equal(await page.locator(".stellar-star-card.reached").count(),2);
    await page.locator(".stellar-hero").scrollIntoViewIfNeeded();
    await capture(page,"stellar-phone-two-stars");
    await back(page);
    // Forest earns points and its own route progress, even when stopping gently partway.
    await start(page,{course:"forest",when:"2026-12-28T19:00:00+09:00",seconds:60});
    await waitPoints(page,30);
    v=await state(page);assert.equal(v.routes.altair,undefined);assert.equal(v.routes["forest-stump"],10);assert.equal(v.points,30);
    assert(await page.locator("#stellar-result").textContent().then(t=>t.includes("+10")&&t.includes("今回の道のり")&&!t.includes("今回の飛距離")));
    // Upgrade an already owned item for the exact same 25P; verify Lv.2 and next flight.
    await cockpit(page,true);
    const engine=page.locator('button[data-upgrade="engine"]');
    assert.equal(await engine.getAttribute("data-level"),"1");
    assert(await engine.isEnabled());
    assert((await engine.textContent()).includes("25 P"));
    const beforeRepeat={...v};
    await engine.click();await waitPoints(page,5);
    v=await state(page);
    assert.equal(v.upgrades.filter(id=>id==="engine").length,2);
    assert.equal(await engine.getAttribute("data-level"),"2");
    assert(await engine.isDisabled());
    assert((await page.locator(".stellar-range").textContent()).includes("60"));
    assert.deepEqual(v.claims,beforeRepeat.claims);assert.deepEqual(v.routes,beforeRepeat.routes);
    await capture(page,"stellar-phone-level2");
    await page.reload();assert.deepEqual(await state(page),v);
    await cockpit(page);
    assert.equal(await page.locator(".stellar-star-card.reached").count(),2);
    assert.equal(await page.locator('button[data-upgrade="engine"]').getAttribute("data-level"),"2");
    await back(page);
    // Export via the user's actual history button and download.
    await page.locator("#btn-history").click();await page.waitForSelector("#screen-history.active");
    const downloading=page.waitForEvent("download");
    await page.locator("#screen-history details").evaluate(d=>d.open=true);
    await page.locator("#btn-export").click();
    const download=await downloading, backup=JSON.parse(await readFile(await download.path(),"utf8"));
    assert.deepEqual(backup.stellar,v);assert.equal(backup.version,2);
    assert.equal(backup.sessions.length,5);
    // Offline reload and all UI still available, with no reissue.
    await ctx.setOffline(true);await page.reload();await cockpit(page);
    assert.deepEqual(await state(page),v);
    assert.equal(await page.locator(".stellar-star-card.reached").count(),2);
    await ctx.close();

    // Import the backup in a fresh context, then re-import (never duplicate).
    const restoredCtx=await context(), restored=await init(restoredCtx);await restored.goto(url);
    async function importFile(p,data){
      if(!(await p.locator("#screen-history").isVisible())){await p.locator("#btn-history").click();await p.waitForSelector("#screen-history.active");}
      const dialog=p.waitForEvent("dialog");
      await p.locator("#import-file").setInputFiles({name:"backup.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(data))});
      await dialog;
      await p.waitForFunction(()=>document.querySelector("#import-file").value==="",undefined,{polling:50});
    }
    await importFile(restored,backup);assert.deepEqual(await state(restored),v);
    await importFile(restored,backup);assert.deepEqual(await state(restored),v);
    const other={...backup,stellar:{...v,target:"rigel"}};
    await importFile(restored,other);assert.deepEqual(await state(restored),v);
    await restoredCtx.close();

    // Upgrade a real v1 installation without touching its points, visits or claims.
    const oldCtx=await context(), oldPage=await init(oldCtx);await oldPage.goto(url);
    const {targets:unusedTargets,...oldSource}=beforeRepeat;const oldV1={...oldSource,version:1,routes:Object.fromEntries(Object.entries(oldSource.routes).filter(([id])=>!id.startsWith("forest-")&&!id.startsWith("ocean-")))};
    await oldPage.evaluate(({k,old})=>localStorage.setItem(k,JSON.stringify(old)),{k:key,old:oldV1});
    await oldPage.reload();await cockpit(oldPage);
    assert.equal(await oldPage.locator('button[data-upgrade="engine"]').getAttribute("data-level"),"1");
    assert.equal((await state(oldPage)).version,1);
    await oldPage.locator('button[data-upgrade="engine"]').click();await waitPoints(oldPage,5);
    const migrated=await state(oldPage);
    assert.equal(migrated.version,5);assert.deepEqual(migrated.routes,oldV1.routes);assert.deepEqual(migrated.claims,oldV1.claims);
    assert.equal(migrated.upgrades.filter(x=>x==="engine").length,2);
    await back(oldPage);
    await start(oldPage,{when:"2026-12-29T07:00:00+09:00"});
    await waitPoints(oldPage,35);assert.equal((await state(oldPage)).routes.altair,60);
    assert((await oldPage.locator("#stellar-result").textContent()).includes("60"));
    await oldCtx.close();

    // Legacy import: actual distance 27 + timer-equivalent 13.5 -> 45P,
    // second file copy doesn't create any more.
    const legacyCtx=await context(), legacy=await init(legacyCtx);await legacy.goto(url);
    const legacyData=[{id:"old-a",date:"2026-12-20",slot:"asa",effectiveSec:180,totalDistance:999},{id:"old-b",date:"2026-12-20",slot:"yoru",effectiveSec:90,totalDistance:0,timerOnly:true}];
    await importFile(legacy,legacyData);assert.equal((await state(legacy)).points,45);
    const old=await state(legacy);await importFile(legacy,legacyData);assert.deepEqual(await state(legacy),old);
    await legacy.locator("#screen-history .nav-start").click();await cockpit(legacy);
    await capture(legacy,"stellar-legacy-45");
    await legacy.evaluate(k=>localStorage.setItem(k,"{broken"),key);await legacy.reload();await cockpit(legacy);
    assert(await legacy.locator('button[data-upgrade="engine"]').isDisabled());
    assert(await legacy.locator("#stellar-notice").isVisible());
    await back(legacy);await start(legacy,{course:"ocean",seconds:12});
    assert.equal(await legacy.evaluate(k=>localStorage.getItem(k),key),"{broken");
    assert(await legacy.locator("#stellar-result").textContent().then(t=>t.includes("保存できなかった")));
    await legacyCtx.close();
    // Reproduce the reported 3P balance / +0P with the original v3 stored claim,
    // and verify the saved 180-second record repairs it on reload, no brushing required.
    const recoveryCtx=await context(), recovery=await init(recoveryCtx);await recovery.goto(url);
    const low={id:"2026-12-29T10:00:00.000Z",date:"2026-12-29",slot:"yoru",realSec:18,effectiveSec:10,totalDistance:2.7,completed:false};
    const full={...low,id:"2026-12-29T10:03:10.000Z",realSec:180,effectiveSec:28};
    const old3={version:3,points:3,earned:3,starterPoints:0,migrated:true,
      upgrades:[],routes:{"forest-stump":3},target:"proxima",targets:{forest:"forest-stump",ocean:"ocean-tidepool"},claims:{"2026-12-29/yoru":low.id}};
    await recovery.evaluate(({k,hk,old3,low,full})=>{localStorage.setItem(k,JSON.stringify(old3));localStorage.setItem(hk,JSON.stringify([low,full]));},{k:key,hk,old3,low,full});
    await recovery.reload();await waitPoints(recovery,30);
    const recovered=await state(recovery);assert.equal(recovered.claimCredits["2026-12-29/yoru"],30);
    assert.deepEqual(recovered.routes,old3.routes);
    await recovery.reload();assert.deepEqual(await state(recovery),recovered);
    await recoveryCtx.close();
    // An accidental 18-second start can be cancelled without a record or points.
    const cancelCtx=await context(), cancelled=await init(cancelCtx);await cancelled.goto(url);
    await cancelled.locator("#btn-timer-mode").click();await cancelled.waitForSelector("#screen-brush.active");
    await cancelled.evaluate(()=>window.advanceBrush(18));
    await cancelled.locator("#btn-cancel-brush").click();await cancelled.waitForSelector("#screen-start.active");
    assert.equal(await cancelled.evaluate(k=>localStorage.getItem(k),hk),null);
    assert.equal((await state(cancelled))?.points??0,0);
    // A genuinely saved partial attempt earns 3; the longer one receives 27.
    await start(cancelled,{seconds:18});await waitPoints(cancelled,3);await toStart(cancelled);
    await start(cancelled);await waitPoints(cancelled,30);
    assert((await cancelled.locator("#stellar-result").textContent()).includes("+27 P"));
    await toStart(cancelled);await start(cancelled);await waitPoints(cancelled,30);
    assert((await cancelled.locator("#stellar-result").textContent()).includes("+0 P"));
    await cancelCtx.close();

    // A noon session is independent of existing morning/night claims, including
    // a session that crosses the 15:00 boundary. Same noon slot across courses.
    const lunchCtx=await context(), lunch=await init(lunchCtx);await lunch.goto(url);
    await start(lunch,{when:"2026-12-27T07:00:00+09:00"});await waitPoints(lunch,30);await toStart(lunch);
    let lunchRecord=await start(lunch,{course:"forest",when:"2026-12-27T12:30:00+09:00",seconds:18});
    assert.equal(lunchRecord.slot,"hiru");await waitPoints(lunch,33);await toStart(lunch);
    lunchRecord=await start(lunch,{course:"forest",when:"2026-12-27T14:59:00+09:00"});
    assert.equal(lunchRecord.slot,"hiru");await waitPoints(lunch,60);
    assert((await lunch.locator("#stellar-result").textContent()).includes("昼のポイントは合計 30/30P"));
    await toStart(lunch);await start(lunch,{course:"ocean",when:"2026-12-27T13:00:00+09:00"});
    await waitPoints(lunch,60);await toStart(lunch);
    await start(lunch,{when:"2026-12-27T19:00:00+09:00"});await waitPoints(lunch,90);
    await toStart(lunch);await lunch.reload();await lunch.locator("#btn-history").click();
    assert.equal(await lunch.locator("#hist-list td").filter({hasText:/^昼$/}).count(),3);
    assert.deepEqual((await state(lunch)).claimCredits,{"2026-12-27/asa":30,"2026-12-27/hiru":30,"2026-12-27/yoru":30});
    await lunchCtx.close();

    // Two live tabs on the same origin share the Web Lock and claim. Finishing
    // simultaneously must mint just one normal slot and one arrival.
    const raceCtx=await context(), pa=await init(raceCtx), pb=await init(raceCtx);
    await Promise.all([pa.goto(url),pb.goto(url)]);
    await Promise.all([start(pa),start(pb)]);
    const race=await state(pa);
    assert.equal(race.points,30);assert.equal(race.routes.proxima,30);
    assert.equal(Object.keys(race.claims).length,1);
    assert.equal([await pa.locator("#stellar-result .stellar-arrival").count(),await pb.locator("#stellar-result .stellar-arrival").count()].reduce((a,b)=>a+b,0),1);
    // Simultaneous click requests for the same level must not spend it twice.
    await Promise.all([cockpit(pa,true),cockpit(pb,true)]);
    await Promise.all([pa.locator('button[data-upgrade="engine"]').dispatchEvent("click"),pb.locator('button[data-upgrade="engine"]').dispatchEvent("click")]);
    await waitPoints(pa,5);assert.deepEqual((await state(pb)).upgrades,["engine"]);
    await raceCtx.close();
    // New maps: actual course-specific menus and paid gear; common wallet and global slot.
    const tripCtx=await context(), trip=await init(tripCtx);await trip.goto(url);
    await cockpit(trip,false,"forest");
    assert.equal(await trip.locator("#screen-stellar").getAttribute("data-course"),"forest");
    assert.equal(await trip.locator("[data-star-card]").count(),9);assert.equal(await trip.locator("[data-upgrade-card]").count(),3);
    assert.equal(await trip.locator("[data-upgrade-card=forest-compass]").count(),1);assert.equal(await trip.locator("[data-upgrade-card=engine]").count(),0);
    await back(trip);await start(trip,{course:"forest"});
    await waitPoints(trip,30);assert.equal((await state(trip)).routes["forest-stump"],30);
    assert((await trip.locator("#stellar-result").textContent()).includes("切りかぶの庭"));assert((await trip.locator("#btn-result-stellar").textContent()).includes("次の行き先"));
    await cockpit(trip,true,"forest");await trip.locator('button[data-upgrade="forest-compass"]').click();await waitPoints(trip,5);
    await trip.locator('button[data-target="forest-bridge"]').click();
    await trip.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).targets.forest==="forest-bridge",key,{polling:50});
    await trip.locator('button[data-course-map="ocean"]').click();
    assert.equal(await trip.locator("[data-upgrade-card=ocean-compass]").count(),1);
    assert.equal(await trip.locator("[data-upgrade-card=forest-compass]").count(),0);
    assert((await trip.locator(".stellar-range").textContent()).includes("30"));
    await back(trip);await start(trip,{course:"ocean",when:"2026-12-27T19:00:00+09:00"});
    await waitPoints(trip,35);assert.equal((await state(trip)).routes["ocean-tidepool"],30);
    await cockpit(trip,true,"ocean");await trip.locator('button[data-upgrade="ocean-compass"]').click();await waitPoints(trip,10);
    await trip.locator('button[data-target="ocean-eelgrass"]').click();await trip.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).targets.ocean==="ocean-eelgrass",key,{polling:50});
    await trip.locator('button[data-course-map="forest"]').click();assert((await trip.locator(".stellar-range").textContent()).includes("36"));
    await back(trip);await start(trip,{course:"forest",when:"2026-12-28T07:00:00+09:00"});
    await waitPoints(trip,40);assert.equal((await state(trip)).routes["forest-bridge"],36);
    await cockpit(trip,true,"forest");await trip.locator('button[data-upgrade="forest-compass"]').click();await waitPoints(trip,15);
    assert.equal(await trip.locator('button[data-upgrade="forest-compass"]').getAttribute("data-level"),"2");
    assert((await trip.locator(".stellar-range").textContent()).includes("42"));
    await trip.locator('button[data-course-map="space"]').click();assert((await trip.locator(".stellar-range").textContent()).includes("30"));
    await back(trip);await start(trip,{course:"space",when:"2026-12-28T08:00:00+09:00"});
    await waitPoints(trip,15);assert.equal((await state(trip)).routes.proxima,undefined);
    await toStart(trip);await cockpit(trip,false,"forest");await capture(trip,"forest-level2");
    await trip.locator('button[data-course-map="ocean"]').click();await capture(trip,"ocean-level1");
    await trip.reload();await cockpit(trip,false,"ocean");assert.equal(await trip.locator('button[data-upgrade="ocean-compass"]').getAttribute("data-level"),"1");
    await tripCtx.setOffline(true);await trip.reload();await cockpit(trip,false,"forest");assert.equal(await trip.locator('button[data-upgrade="forest-compass"]').getAttribute("data-level"),"2");
    await tripCtx.close();
    // Actual app entry + atlas layout, not a separately rendered mock.
    for(const [width,height] of [[320,568],[360,740],[390,844],[1366,650],[740,360]]){
      const lc=await context({viewport:{width,height}}), lp=await init(lc);await lp.goto(url);
      assert(await lp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if(width===320)assert(await lp.locator("#btn-stellar").evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight));
      await cockpit(lp);
      assert(await lp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.equal(await lp.locator("[data-star-card]").count(),9);
      for(const c of ["forest","ocean"]){await lp.locator(`button[data-course-map="${c}"]`).click();assert.equal(await lp.locator("[data-star-card]").count(),9);assert(await lp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
      if(width===1366)await capture(lp,"stellar-desktop-entry");
      await lc.close();
    }
    assert.deepEqual(errors,[]);
    console.log("PASS: 3min→30P→buy→36 flight→two stars; repeated 25P upgrade→Lv.2; duplicate slot; forest partial; reload; backup/legacy; broken state; old cache cleanup/offline; independent forest and ocean journeys, common points.");
  }finally{await browser?.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
