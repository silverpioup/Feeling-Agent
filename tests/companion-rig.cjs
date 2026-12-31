// Exercise real browser events and the complete post-skinning hand feedback
// loop at multiple frame rates. No audio devices, server or chat database.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");

async function setup(id) {
  const d = window.driver;
  let seed=1729;
  Math.random=()=>((seed=1664525*seed+1013904223>>>0)/4294967296);
  d.resetMotion();
  d.elapsed=0;
  await d.load("/vrm/"+id+".vrm", {persona:id});
  d.liveStarted=true;
  d.air=d.environment.air;
  d.setFraming("portrait");
  d.camLookY=d.camLookYTarget;
  d.camDist=d.camDistTarget;
  d.camYaw=d.camYawTarget=id==="lin"?-.17:.14;
  d._updateCamera(0);
  d.camera.updateMatrixWorld();
  window.frame=(step=1/60)=>{
    d.elapsed+=step;
    d._animate(step);
    d.vrm.scene.updateMatrixWorld(true);
  };
  frame();
  d.life.scheduled=null;
  d.life.next=5000;
  for(let i=0;i<87;i++)frame();
  const {x,y,key}=d.headwear.project(d.camera);
  const r=d.canvas.getBoundingClientRect();
  return {x:r.left+(1+x)*r.width*.5,y:r.top+(1-y)*r.height*.5,key};
}

async function play({name,audible,fps}) {
  const d=window.driver, h=d.life;
  if(audible) {
    d.setSpeaking(true);
    d.deliver({emotion:"warm",intensity:.39,expression:"warm",tone:"会心",
      motion:{gesture:"still"},index:0,read_ms:2900,ornament:true},true);
  }
  for(let i=0;i<fps && h.name!==name;i++)frame(1/fps);
  if(h.name!==name) throw Error("The request failed to reach "+name+" ("+h.name+")");
  const hand=h.lead,side=hand===h.left?"left":"right";
  const bone=n=>d.bones.get(side+n).node;
  const pos=n=>bone(n).getWorldPosition(bone(n).position.clone());
  let wrist=pos("Hand"),q=bone("Hand").quaternion.clone();
  const errors=[];
  let bend=0,speed=0,spin=0,eye=.5;
  const activeName=h.name;
  for(let i=0;i<fps*6 && h.name===activeName;i++){
    if(audible)d.setMouthEnergy(.4+.26*Math.cos(d.elapsed*13),[.1,.5,.1,.1,.2]);
    frame(1/fps);
    const age=(d.elapsed-h.start)/h.length;
    const w=pos("Hand"), tip=pos("MiddleProximal");
    bend=Math.max(bend,w.clone().sub(pos("LowerArm")).angleTo(tip.sub(w)));
    speed=Math.max(speed,w.distanceTo(wrist)*fps);
    spin=Math.max(spin,q.angleTo(bone("Hand").quaternion)*fps);
    eye=Math.min(eye,pos("MiddleDistal").distanceTo(pos("Eye")));
    if(age>.43 && age<.68 && hand.guide)errors.push(hand.guide.error*1000);
    wrist=w;
    q.copy(bone("Hand").quaternion);
  }
  errors.sort((a,b)=>a-b);
  const median=errors[Math.floor(errors.length/2)];
  const contact=errors.filter(x=>x<13).length/fps;
  if(audible)d.setSpeaking(false);
  if(h.name===activeName || hand.guide)throw Error("Wrist did not release");
  return {name,side,audible,median,contact,bend,spin,speed,eye};
}

(async()=>{
  const browser=await chromium.launch({channel:"chrome",args:["--enable-unsafe-swiftshader"]});
  try {
    const page=await browser.newPage({viewport:{width:840,height:920}});
    const base=path.join(__dirname,"../frontend");
    await page.route("**/*",route=>{
      const url=new URL(route.request().url());
      if(url.pathname==="/")return route.fulfill({contentType:"text/html",body:
        '<script type="importmap">{"imports":{"three":"/vendor/three.module.min.js"}}</script>'+
        '<body style="margin:0"><div style="height:920px;width:840px"><canvas style="width:100%;height:100%;display:block"></canvas></div></body>'});
      return /^\/(js|vendor|vrm)\/[a-zA-Z0-9._-]+$/.test(url.pathname)
        ?route.fulfill({path:path.join(base,url.pathname)}):route.abort();
    });
    await page.goto("http://127.0.0.1:18765/");
    await page.evaluate(async()=>{
      const {VRMDriver}=await import("/js/vrm-driver.js");
      window.driver=new VRMDriver(document.querySelector("canvas"));
      cancelAnimationFrame(driver.rafId);
    });
    for(const [id,name] of [["cheng","pin"],["lin","nudge"],["nuan","tinkle"]]){
      const {x,y,key}=await page.evaluate(setup,id);
      await page.mouse.move(x,y);
      await page.waitForFunction(k=>driver.canvas.dataset.prop===k,key,{timeout:900});
      await page.mouse.click(x,y);
      assert.equal(await page.evaluate(()=>driver.dialogueContext().touch),key);
      for(const fps of [60,30,20]){
        const report=await page.evaluate(play,{name,audible:fps!==60,fps});
        console.log(id,fps,JSON.stringify(report,(_,v)=>typeof v==="number"?Number(v.toFixed(3)):v));
        assert.equal(report.side,id==="lin"?"right":"left");
        assert.ok(report.contact>.24 && report.median<13,"Index finger missed the fixture");
        assert.ok(report.bend<1.03 && report.spin<10 && report.speed<2.55,"Wrist limits");
        assert.ok(report.eye>.047,"Finger crossed eye");
      }
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});

