// Isolated full-rig test with an audio clock. The route reads only local
// modules and bundled assets, no account, chat database or inference server.
const assert=require("node:assert/strict");
const {chromium}=require("playwright"),path=require("node:path"), fs=require("node:fs");
const output=process.argv.includes("--proof")?process.argv[process.argv.indexOf("--proof")+1]:null;
if(output)fs.mkdirSync(output,{recursive:true});
(async()=>{const browser=await chromium.launch({channel:"chrome",args:["--enable-unsafe-swiftshader","--mute-audio"]});
try {
 const page=await browser.newPage({viewport:{width:460,height:540}}),root=path.resolve(__dirname,"../frontend");
 await page.route("**/*",route=>{
      const url=new URL(route.request().url());
      if(url.pathname==="/")return route.fulfill({contentType:"text/html",body:
        '<script type="importmap">{"imports":{"three":"/vendor/three.module.min.js"}}</script>'+
        '<body style="margin:0"><div style="height:540px;width:460px"><canvas style="width:100%;height:100%"></canvas></div></body>'});
      return /^\/(js|vendor|vrm|assets)\/[a-zA-Z0-9._-]+$/.test(url.pathname)
        ?route.fulfill({path:path.join(root,url.pathname)}):route.abort();
    });
 await page.goto("http://127.0.0.1:18765/");
 await page.evaluate(async()=>{
    let seed=950195;
    Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    localStorage.setItem("feeling-resolution","native");
    const {VRMDriver}=await import("/js/vrm-driver.js");
    window.T=await import("three");
    window.d=new VRMDriver(document.querySelector("canvas"));cancelAnimationFrame(d.rafId);
    d.renderer.setClearColor(0x766e65,1);
    window.load=async id=>{
      d.resetMotion();d.environment.active=null;
      await d.load("/vrm/"+id+".vrm",{persona:id});d.liveStarted=true;
      d.environment.active={place:d.atmosphere,controller:{}};
      d.air=d.environment.air;d.setFraming("full");
      d.camDist=d.camDistTarget;d.camLookY=d.camLookYTarget;d._updateCamera(0);d.camera.updateMatrixWorld();
      window.frame=dt=>{d.elapsed+=dt;d._animate(dt);d.vrm.scene.updateMatrixWorld(true);d.noteMotion()};
      frame(1/30);d.life.next=1000;for(let i=0;i<60;i++)frame(1/30)
    };
    window.bone=n=>d.bones.get(n).node;
    window.pos=n=>bone(n).getWorldPosition(new T.Vector3());
    window.snap=()=>{d._updateShadows();d.updatePortrait(d.atmosphere,d.elapsed,d.camYaw,0,d.air,d.faceWeights);
        d.renderer.render(d.scene,d.camera);return d.canvas.toDataURL().split(",")[1]};
 });

 const score=JSON.parse(fs.readFileSync(path.join(root,"assets/songs/score.json"),"utf8"));
 const errors=[];
 page.on("pageerror",e=>errors.push(e.message));
 for(const [id,{bpm}] of Object.entries(score)){
   const lips=JSON.parse(fs.readFileSync(path.join(root,"assets/songs",id+"-lips.json"),"utf8"));
   await page.evaluate(id=>load(id),id);
   const cases=[["dance","full",20],["both","full",60],["sing","portrait",30],["release","half",30]];
   for(const [mode,framing,fps] of cases){
     const out=await page.evaluate(({mode,framing,fps,rate,lips,proof})=>{
       const beats=mode==="release"?32:40, bpm=mode==="release"?64:rate,dt=1/fps;
       const vocal=mode==="sing"||mode==="both",dance=mode==="dance"||mode==="both";
       d.resetMotion();d.setEmotion("warm",.4,"warm");d.setSpeaking(vocal);
       d.setFraming(framing);
       d.camDist=d.camDistTarget;d.camLookY=d.camLookYTarget;d._updateCamera(0);
       const ticks=proof ? mode==="sing"?[6.3,17.6,24.6,26.3,34.2]
         : mode==="release"?[3.3,11.5,19.66,30.6]:mode==="dance"?[5.66,12.61,17.5,22.33,25.6,33.65]:[]:[];
       const shots=[], last={};
       const check=(yes,msg)=>{if(!yes)throw Error(msg)};
       const report={bound:0,top:-1,lift:0,legSpeed:0,wristSpeed:0,turn:0,
         toeSlip:0,ankleSlip:0,minGap:1,planted:0,width:0,roll:0,fingers:0,
         mouth:0,release:0,head:0,iris:0,interrupt:0};
       const before=pos("head");
       const hips=bone("hips"),l=pos("leftFoot"),r=pos("rightFoot");
       const old=bone("leftIndexProximal").quaternion.clone();
       const oldEye=bone("leftEye").quaternion.clone();
       const step=beat=>{
         const note=vocal?lips[Math.floor(60*beat/bpm/.04)]:null;
         const energy=note?.[0]??(.26+.62*Math.pow(.5+.5*Math.cos(beat*Math.PI*2),4));
         if(vocal)d.setMouthEnergy(energy,note?.slice(2),note?.[1]||0);
         d.setDance({mode,beat,bpm,beats,energy,level:Math.min(1,beat/1.3,(beats-beat)/1.8)});
         d._updateCamera(dt);d.camera.updateMatrixWorld();frame(dt);
       };
       for(let f=0;f<=Math.ceil(beats*60/bpm*fps);f++){
         const beat=Math.min(beats,f*bpm/(60*fps));
         step(beat);
         const t=d.dance;
         check(t&&t.mode===mode,"lost dance");
         check(!d.life.name || d.life.interrupted,"idle override");
         report.head=Math.max(report.head,pos("head").distanceTo(before));
         report.iris=Math.max(report.iris,oldEye.angleTo(bone("leftEye").quaternion));
         report.fingers=Math.max(report.fingers,old.angleTo(bone("leftIndexProximal").quaternion));
         report.mouth=Math.max(report.mouth,d.mouthSmooth);
         report.minGap=Math.min(report.minGap,pos("leftHand").distanceTo(pos("rightHand")));
         report.width=Math.max(report.width,Math.abs(hips.position.x-d.restHips.x));
         report.roll=Math.max(report.roll,Math.abs(bone("head").rotation.z));
         report.release=Math.max(report.release,t.shoulder);
         for(const leg of t.legs){
           const side=leg.prefix, ankle=pos(side+"Foot"), hand=pos(side+"Hand");
           const tip=pos(side+"MiddleDistal").project(d.camera);
           report.bound=Math.max(report.bound,Math.abs(tip.x));
           report.top=Math.max(report.top,tip.y);
           if(dance&&beat>4&&beat<beats-4){
             const sole=ankle.y-(side==="left"?l:r).y;
             report.lift=Math.max(report.lift,sole);
             const expected=hips.parent.localToWorld(leg.wanted.clone());
             check(ankle.distanceTo(expected)<1e-5,"ankle missed target");
           }
           const toes=pos(side+"Toes"), old=last[side];
           const locked=t.w>.9999 && !leg.inFlight;
           if(old){
             if(locked && old.locked){
               report.ankleSlip=Math.max(report.ankleSlip,old.anchor.distanceTo(ankle));
               report.toeSlip=Math.max(report.toeSlip,old.tip.distanceTo(toes));
               report.planted++;
             }
             report.legSpeed=Math.max(report.legSpeed,ankle.distanceTo(old.ankle)*fps);
             report.wristSpeed=Math.max(report.wristSpeed,hand.distanceTo(old.hand)*fps);
             report.turn=Math.max(report.turn,bone(side+"Hand").quaternion.angleTo(old.q)*fps);
           }
           last[side]={hand,ankle,locked,q:bone(side+"Hand").quaternion.clone(),
             anchor:locked&&old?.locked?old.anchor:ankle,tip:locked&&old?.locked?old.tip:toes};
         }
         if(ticks.length&&beat>=ticks[0])shots.push([ticks.shift(),snap()]);
       }
       d.setDance(null);d.setSpeaking(false);for(let i=0;i<fps;i++)frame(dt);
       check(!d.dance,"score retained after stop");
       // Restart, hold a beat during a pause, try a direct touch, then
       // stop mid-sweep. No cue may replay during the return to rest.
       for(let i=0;i<fps*2;i++)step(5.36);
       const first=pos("leftHand");
       for(let i=0;i<fps;i++)frame(dt);
       check(pos("leftHand").distanceTo(first)<.036,"moving while clock stopped");
       d._react({part:"arm",zone:"hand",region:"palm",side:"left"});
       for(let i=0;i<fps*.37;i++)step(5.36+i*bpm/(60*fps));
       check(d.touch&&d.dance.w===0,"touch should take priority");
       d.resetMotion();
       for(let i=0;i<fps;i++)frame(dt);
       check(!d.dance&&!d.touch,"gesture reset");
       for(let i=0;i<fps;i++)step(17.14);
       d.setDance(null);
       for(let i=0;i<fps;i++){
         const wrist=pos("rightHand");frame(dt);
         report.interrupt=Math.max(report.interrupt,pos("rightHand").distanceTo(wrist)*fps);
       }
       check(!d.dance&&d.life.mode!=="busy","failed to relax");
       return {report,shots};
     },{mode,framing,fps,rate:bpm,lips,proof:!!output});
     const m=out.report;
     console.log(id,mode,fps,JSON.stringify(m,(k,v)=>typeof v==="number"?+v.toFixed(5):v));
     for(const [mark,image] of out.shots)fs.writeFileSync(path.join(output,id+"-"+mode+"-"+mark+".png"),Buffer.from(image,"base64"));
     assert.ok(Object.values(m).every(Number.isFinite));
     assert.ok(m.top<.95 && m.bound<.992);
     assert.ok(m.planted>fps*10 && m.ankleSlip<.0001 && m.toeSlip<.001);
     assert.ok(m.legSpeed<1.5 && m.wristSpeed<2.1 && m.turn<12 && m.interrupt<2.8);
     assert.ok(m.fingers>.11 && m.head>.025 && m.iris>.025 && m.roll>.032 && m.minGap>.067);
     if(mode==="both"||mode==="sing")assert.ok(m.mouth>.31);
     else assert.equal(m.mouth,0);
     if(mode==="dance"||mode==="both")assert.ok(m.lift>.042&&m.width>.104);
     if(mode==="release")assert.ok(m.release>.17);
   }
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
