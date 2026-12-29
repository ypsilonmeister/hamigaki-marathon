// Optional, with Playwright installed: node test/brush-browser.cjs
// Serve locally; no production dependency or external request is needed.
const { chromium } = require("playwright");
const { createServer } = require("node:http");
const { readFile, mkdir } = require("node:fs/promises");
const path = require("node:path");
const assert = require("node:assert/strict");
const root = path.resolve(__dirname, "..");
const captures = process.env.SCREENSHOT_DIR;
(async()=>{
  const server=createServer(async(req,res)=>{
    try{
      let pathname=new URL(req.url,"http://localhost").pathname;
      if(pathname==="/")pathname="/index.html";
      const file=path.resolve(root,"."+pathname);
      if(!file.startsWith(root+path.sep)) throw Error("outside root");
      const bytes=await readFile(file), ext=path.extname(file);
      res.setHeader("content-type",({".html":"text/html;charset=utf-8",".js":"text/javascript",".css":"text/css",".mp3":"audio/mpeg",".svg":"image/svg+xml",".png":"image/png",".webmanifest":"application/manifest+json"})[ext] || "application/octet-stream");
      res.end(bytes);
    }catch{res.writeHead(404).end();}
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const url="http://127.0.0.1:"+server.address().port+"/";
  let browser;
  try{
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE || undefined,args:["--no-sandbox","--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream"]});
    if(captures)await mkdir(captures,{recursive:true});
    const errors=[];
    const capture=async(p,name)=>{if(captures)await p.screenshot({path:path.join(captures,name+".png")});};
    async function layout(page,camera){
      const measure=await page.evaluate(()=>{
        const rect=s=>{const b=document.querySelector(s).getBoundingClientRect();return {x:b.x,y:b.y,width:b.width,height:b.height,bottom:b.bottom}};
        return {width:innerWidth,height:innerHeight,scroll:document.documentElement.scrollWidth,guide:rect("#mouth-map"),button:rect("#btn-finish-early"),camera:rect("#brush-camera .video-wrap")};
      });
      assert(measure.scroll<=measure.width); assert(measure.guide.width>=200); assert(measure.guide.height>=120);
      assert(measure.guide.bottom<=measure.height);assert(measure.button.bottom<=measure.height);
      if(camera){assert(measure.camera.width>=160);assert(Math.abs(measure.camera.width/measure.camera.height-4/3)<.01);assert(measure.camera.bottom<=measure.height);}
      else assert.equal(measure.camera.width,0);
      return measure;
    }
    for(const [width,height] of [[320,568],[360,740],[390,844],[1366,650],[740,360]]){
      const ctx=await browser.newContext({viewport:{width,height},permissions:["camera"]});
      const page=await ctx.newPage();page.on("pageerror",e=>errors.push(e.message));
      await page.goto(url);
      const course=width===390?"space":width===360?"ocean":"forest";
      await page.locator(`label:has(input[value="${course}"])`).click();
      assert.equal(await page.locator("input[name=adventure-course]:checked").inputValue(),course);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if(width===390) await capture(page,"phone-course-choice");
      await page.click("#btn-timer-mode");
      await page.waitForFunction(()=>document.querySelector("#time-left").textContent!=="3:00");
      await layout(page,false);
      assert.equal(await page.locator("#adventure-panel").getAttribute("data-course"),course);
      assert.equal(await page.locator("#adventure-panel").getAttribute("data-step"),"1");
      assert(await page.locator("#adventure-scene svg").isVisible());
      if(width===390)await capture(page,"phone-guide");
      await page.click("#btn-finish-early");await page.waitForSelector("#screen-result.active");
      assert.equal(await page.locator("#result-adventure").getAttribute("data-completed"),"false");
      assert.equal(await page.locator("#result-adventure").getAttribute("data-course"),course);
      assert(await page.locator("#result-summary").textContent().then(t=>t.includes("できた時間")&&t.includes("うごいた距離")));
      assert(await page.locator("#result-zones").textContent().then(t=>t.includes("ほんとうにかかった時間")&&t.includes("ストローク")));
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.equal(await page.locator("#result-adventure h3").textContent(),"きょうは ここまで");
      if(width===390)await capture(page,"phone-partial");
      await page.click("#screen-result .nav-start");
      await page.locator('label:has(input[value="ocean"])').click();await page.click("#btn-start");
      await page.waitForFunction(()=>document.querySelector("#brush-video").srcObject?.active && !document.querySelector(".camera-starting"));
      await page.waitForFunction(()=>{const v=document.querySelector("#brush-video");return v.videoWidth>0 && v.currentTime>0 && v.readyState>=2});
      assert.equal(await page.locator("#adventure-panel").getAttribute("data-course"),"ocean");
      assert(await page.locator("#blob-dot").isHidden());
      const m=await layout(page,true);console.log("layout",width,height,JSON.stringify(m));
      if(width===390)await capture(page,"phone-camera");
      if(width===320)await capture(page,"small-phone-camera");
      if(width===1366)await capture(page,"desktop-camera");
      const track=await page.evaluateHandle(()=>document.querySelector("#brush-video").srcObject.getTracks()[0]);
      await page.click("#btn-cancel-brush");await page.waitForSelector("#screen-start.active");assert.equal(await track.evaluate(t=>t.readyState),"ended");
      await ctx.close();
    }
    const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:"reduce"});
    const page=await ctx.newPage();page.on("pageerror",e=>errors.push(e.message));page.on("dialog",d=>d.accept());
    // Drive the real controller through the actual start button, advancing its frames
    // deterministically rather than waiting three wall-clock minutes.
    await page.addInitScript(()=>{
      navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException("Denied","NotAllowedError");};
      let ts=performance.now(), nextId=1;const frames=new Map();
      window.requestAnimationFrame=cb=>{const id=nextId++;frames.set(id,cb);return id;};
      window.cancelAnimationFrame=id=>frames.delete(id);
      Object.defineProperty(performance,"now",{value:()=>ts});
      window.advanceBrush=(seconds)=>{for(let i=0;i<seconds*20;i++){ts+=50; const q=[...frames.values()];frames.clear();for(const fn of q)fn(ts);}};
    });
    await page.goto(url);await page.locator('label:has(input[value="ocean"])').click();
    await page.locator("#btn-start").dispatchEvent("click");
    await page.evaluate(()=>window.advanceBrush(.25));
    assert(await page.locator("#brush-camera").isHidden());
    assert.equal(await page.locator("#adventure-panel").getAttribute("data-course"),"ocean");
    assert.equal(await page.locator("#adventure-traveler").evaluate(e=>getComputedStyle(e).transitionDuration),"0s");
    const stages=[
      ...["omote","ura","kamu"].flatMap(surface=>["UR","UL","LL","LR"].map(part=>[surface,[part],surface==="kamu"?7.5:15])),
      ["omote",["UF","LF"],15],["ura",["UF"],7.5],["ura",["LF"],7.5]
    ];
    for(const [i,[face,parts,duration]] of stages.entries()){
      assert.equal(await page.locator("#guide-step").textContent(),(i+1)+" / 15");
      assert.equal(await page.locator("#adventure-panel").getAttribute("data-step"),String(i+1));
      assert.equal(await page.locator("#adventure-panel").getAttribute("data-chapter"),String(Math.floor(i/4)));
      assert.equal(await page.locator("#adventure-traveler").evaluate(e=>parseFloat(e.style.left).toFixed(4)),(6+88*(i+.5)/15).toFixed(4));
      if([0,4,8,12].includes(i))await capture(page,"phone-ocean-"+Math.floor(i/4));
      assert.equal(await page.locator("#mouth-map svg").getAttribute("data-face"),face);
      const targets=await page.locator(".guide-tooth.selected").evaluateAll(els=>[...new Set(els.map(e=>e.dataset.part))]);
      assert.deepEqual(targets,parts);
      assert.equal(await page.locator(".route-stop.next").count(),i+1===stages.length?0:1);
      assert(await page.locator(".guide-tooth.selected").evaluateAll(els=>{
        const all=els[0].ownerSVGElement.getBoundingClientRect(), cx=all.x+all.width/2,cy=all.y+all.height/2;
        return els.every(el=>{
          const b=el.getBoundingClientRect(), x=b.x+b.width/2, y=b.y+b.height/2, part=el.dataset.part;
          return (part[0]==="U"?y<cy:y>cy) && (part[1]==="F" || (part[1]==="R"?x>cx:x<cx));
        });
      }));
      assert.equal(await page.locator(".route-stop.done:not(.active)").count(),i);
      // Verify actual rendered SVG geometry, not just the zone's label:
      // the full half-band must fill its face and leave the opposite face
      // white. An arrow points from the marked side towards each target.
      assert(await page.locator(".guide-face").evaluateAll((els,face)=>els.every(el=>{
        const inFace=(x,y)=>el.isPointInFill(new DOMPoint(x,y));
        const box=el.getBBox();
        const g=el.closest(".guide-tooth");
        const matrix=g.getScreenCTM();
        const center=new DOMPoint(0,0).matrixTransform(matrix);
        const sample=new DOMPoint(0,face==="omote"?-4:face==="ura"?4:0).matrixTransform(matrix);
        const svg=el.ownerSVGElement;
        const origin=new DOMPoint(140,87).matrixTransform(svg.getScreenCTM());
        const outward=(sample.x-center.x)*(center.x-origin.x)+(sample.y-center.y)*(center.y-origin.y);
        if(face==="omote")return box.width>=20 && box.height>=10 && inFace(0,-4) && inFace(5,-4) && !inFace(0,4) && !inFace(0,0) && outward>0;
        if(face==="ura")return box.width>=20 && box.height>=10 && inFace(0,4) && inFace(5,4) && !inFace(0,-4) && !inFace(0,0) && outward<0;
        return inFace(0,0)&&!inFace(0,-7)&&!inFace(0,7)&&outward===0;
      }),face));
      assert.equal(await page.locator(".guide-arrow").count(),face==="kamu"?0:parts.length);
      assert(await page.locator(".guide-arrow").evaluateAll((els,face)=>els.every(el=>{
        const start=el.getPointAtLength(0), end=el.getPointAtLength(11);
        return face==="omote"?start.y<end.y&&end.y<0:start.y>end.y&&end.y>0;
      }),face));
      const names={0:"phone-right-outer",4:"phone-right-inner",8:"phone-right-chewing",10:"phone-left-lower-chewing",12:"phone-front",13:"phone-upper-front-inner",14:"phone-lower-front-inner"};
      if(names[i])await capture(page,names[i]);
      await page.evaluate(s=>window.advanceBrush(s),duration);
    }
    await page.waitForSelector("#screen-result.active");
    const sessions=await page.evaluate(()=>JSON.parse(localStorage.getItem("hamigaki-sessions-v1")));
    assert.equal(sessions.at(-1).completed,true);assert.equal(sessions.at(-1).timerOnly,true);
    assert.equal(await page.locator("#result-adventure").getAttribute("data-chapter"),"4");
    assert.equal(await page.locator("#result-adventure").getAttribute("data-completed"),"true");
    await capture(page,"phone-ocean-goal");
    const baseline=sessions.at(-1);
    // The other courses use the same real controller, not a visual simulation.
    for(const id of ["forest","space"]){
      await page.locator("#screen-result .nav-start").dispatchEvent("click");
      const radio=page.locator(`input[value="${id}"]`);
      await radio.focus();await page.keyboard.press("Space");
      assert.equal(await page.locator("input[name=adventure-course]:checked").inputValue(),id);
      await page.locator("#btn-timer-mode").dispatchEvent("click");
      await page.evaluate(()=>window.advanceBrush(.25));
      for(const [i,[,,duration]] of stages.entries()){
        assert.equal(await page.locator("#adventure-panel").getAttribute("data-step"),String(i+1));
        assert.equal(await page.locator("#adventure-panel").getAttribute("data-course"),id);
        assert.equal(await page.locator("#adventure-panel").getAttribute("data-chapter"),String(Math.floor(i/4)));
        if([0,4,8,12].includes(i))await capture(page,"phone-"+id+"-"+Math.floor(i/4));
        await page.evaluate(s=>window.advanceBrush(s),duration);
      }
      await page.waitForSelector("#screen-result.active");
      assert.equal(await page.locator("#result-adventure").getAttribute("data-completed"),"true");
      assert.equal(await page.locator("#result-adventure").getAttribute("data-course"),id);
      const record=await page.evaluate(()=>JSON.parse(localStorage.getItem("hamigaki-sessions-v1")).at(-1));
      // Course must not sneak new fields into the session or change its timings.
      assert.deepEqual(Object.keys(record),Object.keys(baseline));
      assert.equal(record.effectiveSec,baseline.effectiveSec);
      assert.deepEqual(record.zones.map(z=>z.effective),baseline.zones.map(z=>z.effective));
      await capture(page,"phone-"+id+"-goal");
    }
    await page.locator("#btn-result-history").dispatchEvent("click");await page.waitForSelector("#screen-history.active");
    // Online install → offline start → JS, guide, and the timer still load.
    await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
    await ctx.setOffline(true);await page.reload();
    await page.locator('label:has(input[value="space"])').click();await page.locator("#btn-timer-mode").dispatchEvent("click");
    assert.equal(await page.locator("#adventure-panel").getAttribute("data-course"),"space");
    assert(await page.locator("#adventure-scene svg").isVisible());
    assert.equal(await page.locator("#guide-location").textContent(),"みぎうえの おくば");
    assert.deepEqual(errors,[]); await ctx.close();
    console.log("Passed: timer, mock camera + release, denied fallback, three courses, four chapters, 15 steps each, result/history, offline reload.");
  }finally{await browser?.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
