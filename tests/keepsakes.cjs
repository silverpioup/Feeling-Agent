// Physical props and invitation-only framing in the isolated demo.
const assert = require("node:assert/strict");
const {chromium} = require("playwright");
const root = "http://127.0.0.1:18765";

async function verify(page) {
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{ if(m.type()==="error")errors.push(m.text().slice(0,120)); });
  await page.route("**/app.js",async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:await response.text()+"\nwindow.lab=state;"});
  });
  await page.goto(root);
  const wait=(cond,arg=null,timeout=14000)=>page.waitForFunction(cond,arg,{timeout});
  await wait(()=>window.lab?.vrm?.vrm && lab.socket?.ws?.readyState===1 &&
    !lab.vrm.motion && document.querySelector("#stageLoader.hidden"));
  assert.equal(await page.evaluate(()=>lab.config.demo_mode),true);
  await page.click("#ambienceBtn");
  await wait(()=>lab.ambience.enabled && lab.ambience.ctx?.state==="running");
  await page.evaluate(()=>{
    const d=lab.vrm;
    window.aim=(name)=>{
      const w=d.environment, c=w.active.controller,pt=d.camera.position.clone();
      if(!c.subject(name,pt,w.visualTime,w.air))throw Error("No target "+name);
      pt.project(d.camera);
      const rect=d.canvas.getBoundingClientRect();
      return {x:rect.left+rect.width*(pt.x+1)/2,y:rect.top+rect.height*(1-pt.y)/2};
    };
    window.pointAt=(name,extra={})=>d.deliver({look:{place:d.atmosphere,name,...extra},motion:{gesture:"still"},
      tone:"会心", emotion:"warm",expression:"warm",index:0,read_ms:2110,intensity:.48},false);
  });
  for(const [i,place,item] of [[0,"lamp","lamp"],[1,"rain","teru"],[2,"sunset","float"],[0,"morning","bell"]]) {
    await page.locator(".companion-tab").nth(i).click();
    await page.evaluate(p=>document.querySelector(".scene-btn[data-scene='"+p+"']").click(),place);
    await wait(p=>{let d=lab.vrm,e=d.environment; return d.atmosphere===p && e.active?.place===p &&
      !e.previous && lab.ambience.current?.place===p && !d.motion && !d.contact &&
      document.querySelector("#stageLoader.hidden");},place);
    assert.equal(await page.evaluate(()=>lab.vrm.dialogueContext().touch),"");
    const {x,y}=await page.evaluate(name=>aim(name),item);
    assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)===lab.vrm.canvas,{x,y}),true,item);
    await page.mouse.click(x,y);
    await wait(name=>lab.vrm.dialogueContext().touch===name,item,1400);
    await wait(name=>lab.vrm.dialogueContext().gaze===name,item,1600);
    await wait(()=>lab.ambience.current.strikeUntil>0 || lab.ambience.current.tickUntil>0,null,1000);
    if(place==="lamp"){
      await wait(()=>lab.vrm.air.bulb<.21);
      await page.evaluate(()=>{
        const d=lab.vrm;
        d.deliver({lamp:"bright",tone:"认真",emotion:"calm",expression:"warm",intensity:.41,
          motion:{gesture:"still"},index:0,read_ms:1400},false);
      });
      await wait(()=>lab.vrm.air.bulb>.99 && lab.vrm.dialogueContext().lamp==="bright");
    }
    await page.evaluate(key=>pointAt(key),item);
    assert.ok(await page.evaluate(()=>!lab.vrm.presentation));
    await page.evaluate(key=>pointAt(key,{tour:true}),item);
    await wait(()=>lab.vrm.presentation?.weight>.996);
    const study=await page.evaluate(name=>{
      const d=lab.vrm,e=d.environment,goal=aim(name);
      const eye=d.bones.get("leftEye").node.getWorldPosition(d.camera.position.clone()).project(d.camera);
      const rect=d.canvas.getBoundingClientRect();
      return [Math.abs(eye.x),Math.abs(eye.y),Math.abs(2*(goal.x-rect.left)/rect.width-1),
        Math.abs(1-2*(goal.y-rect.top)/rect.height),e.viewFocus.distance,d.renderer.getContext().getError()];
    },item);
    console.log(place,item,study.map(n=>n.toFixed(2)).join(" "));
    assert.ok(study[0]<.85 && study[1]<.65,"face is out of frame");
    assert.ok(study[2]<.95 && study[3]<.9 && study[4]>1,"subject is out of frame");
    assert.equal(study[5],0);
    if(item==="bell"){
      await wait(()=>!lab.vrm.presentation && !lab.vrm.environment.viewFocus,null,7200);
    }else{
      await page.mouse.move(250,234);
      await page.mouse.down();
      await page.mouse.move(308,222,{steps:3});
      await page.mouse.up();
      await wait(()=>!lab.vrm.presentation && !lab.vrm.environment.viewFocus,null,1700);
      assert.ok(await page.evaluate(()=>Math.abs(lab.vrm.camYawTarget)>.12));
      await page.evaluate(()=>{lab.vrm.camYawTarget=lab.vrm.pitchTarget=0;});
    }
  }
  await page.evaluate(()=>{
    const d=lab.vrm;
    d.environment.motion="still";
    pointAt("carp",{tour:true});
  });
  assert.ok(await page.evaluate(()=>!lab.vrm.presentation));
  await page.click("#ambienceBtn");
  await wait(()=>!lab.ambience.enabled);
  const silent=await page.evaluate(()=>{
    const engine=lab.ambience;
    const start=engine.current?.strikeUntil;
    engine.ring();
    return start===engine.current?.strikeUntil;
  });
  assert.ok(silent);
  assert.deepEqual(errors,[]);
}

(async()=>{
  const browser=await chromium.launch({channel:"chrome",args:["--mute-audio","--enable-unsafe-swiftshader"]});
  try{await verify(await browser.newPage({viewport:{width:1440,height:900}}));}
  finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

