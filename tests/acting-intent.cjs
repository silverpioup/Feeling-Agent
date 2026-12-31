// In-place animation test on the three real VRMs. Drive a simulation clock
// without making a chat request or playing sound. Pass --proof <directory>
// to render one pose per decision for review.
const assert=require("node:assert/strict"), path=require("node:path"), fs=require("node:fs");
const {chromium}=require("playwright");
async function load(persona) {
  const d=window.d;
  d.resetMotion();
  d.environment.active=null;
  d.elapsed=0;
  let seed=305189;
  Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  await d.load("/vrm/"+persona+".vrm",{persona});
  d.liveStarted=true;
  d.environment.active={place:d.atmosphere,controller:{}};
  d.air=d.environment.air;
  d.setFraming("portrait");
  d.camLookY=d.camLookYTarget;
  d.camDist=d.camDistTarget;
  d._updateCamera(0);
  d.camera.updateMatrixWorld();
  window.frame=dt=>{
    d.elapsed+=dt;
    d._animate(dt);
    d.vrm.scene.updateMatrixWorld(true);
    d.noteMotion();
  };
  frame(1/30);
  d.life.next=1000;
  for(let i=0;i<68;i++)frame(1/30);
}
function run({beat,goal,proof,fps}){
  const d=window.d;
  const node=name=>d.bones.get(name).node;
  const xyz=name=>node(name).getWorldPosition(node(name).position.clone());
  const dt=1/fps;
  const bright=goal==="庆祝";
  const careful=goal==="共情";
  const plan={beat,goal,care:careful,listen:false};
  const tone=careful?"心疼":bright?"高兴":"认真";
  const cue={tone,index:0,emotion:careful?"sad":bright?"happy":"calm",
    expression:careful?"sad":bright?"happy":"neutral",intensity:.52,
    read_ms:3180,motion:{gesture:"still"},care:careful,intent:plan};
  d.resetMotion();
  d.setThinking(true);
  d.receive(careful?"soft":bright?"bright":"attentive",false);
  const sides=["left","right"];
  const wrists=sides.map(s=>xyz(s+"Hand"));
  const palmQ=sides.map(s=>node(s+"Hand").quaternion.clone());
  const headQ=node("head").quaternion.clone();
  const foot0=sides.map(s=>xyz(s+"Foot"));
  const onset=Math.round(fps*.38),speak=Math.round(fps*1.23);
  let head=0,advance=0,tips=.8,elbow=0,closure=1,chinError=0,chinTime=0,
    speed=0,spin=0,eyegap=.8,gap=.8,step=0,task="",snap=null,prior=null,planTime=null;
  for(let i=0;i<fps*5.9;i++){
    if(i===onset){
      prior=d.dialogueContext().beat;
      d.consider(plan);
      if(d.intent?.beat!==beat)throw Error(beat+" not accepted");
      planTime=d.intent.start;
    }
    if(i===speak){
      d.setThinking(false);
      d.deliver(cue,false);
      if(d.intent?.start!==planTime)throw Error("Restarted response on handoff");
    }
    frame(dt);
    if(i<speak){
      if(d.mouthSmooth || d.delivery)throw Error("Mouth preceded speech");
      advance=Math.max(advance,Math.abs(d.inflection?.turn||0)+Math.abs(d.inflection?.nod||0)+Math.abs(d.inflection?.roll||0)+Math.abs(d.inflection?.lean||0));
    }
    if(i<onset)head=Math.max(head,node("head").quaternion.angleTo(headQ));
    if(d.life.direction && d.life.amount>.61)task=d.life.name;
    if(proof && snap===null && i>=onset && ((d.intent?.task && d.life.direction && (d.elapsed-d.life.start)/d.life.length>.44) ||
       (!d.intent?.task && (i-onset)>fps*(beat==="颔首"?.48:.66)))) {
      d.environment.advance(dt);
      d.updatePortrait?.(d.atmosphere,d.elapsed,d.camYaw,0,d.air,d.faceWeights);
      d.renderer.render(d.scene,d.camera);
      snap=d.canvas.toDataURL();
    }
    const pos=sides.map(s=>xyz(s+"Hand"));
    for(let j=0;j<2;j++) {
      const s=sides[j];
      step=Math.max(step,xyz(s+"Foot").distanceTo(foot0[j]));
      speed=Math.max(speed,pos[j].distanceTo(wrists[j])*fps);
      spin=Math.max(spin,palmQ[j].angleTo(node(s+"Hand").quaternion)*fps);
      const wrist=pos[j],axis=wrist.clone().sub(xyz(s+"LowerArm"));
      elbow=Math.max(elbow,axis.angleTo(xyz(s+"MiddleProximal").sub(wrist)));
      const tip=xyz(s+"IndexDistal");
      eyegap=Math.min(eyegap,tip.distanceTo(xyz(s+"Eye")));
      wrists[j]=pos[j];palmQ[j].copy(node(s+"Hand").quaternion);
    }
    tips=Math.min(tips,xyz("leftMiddleDistal").distanceTo(xyz("rightMiddleDistal")));
    gap=Math.min(gap,pos[0].distanceTo(pos[1]));
    if(beat==="合掌" && d.life.direction && d.life.amount>.98) {
      const p=sides.map(s=>node("upperChest").worldToLocal(
        xyz(s+"MiddleDistal").lerp(xyz(s+"MiddleIntermediate"),-.68)));
      closure=Math.min(closure,(p[0].x-p[1].x)*d.facing);
    }
    if(beat==="托腮" && d.life.direction && d.life.amount>.98){
      const progress=(d.elapsed-d.life.start)/d.life.length;
      const id=d.persona;
      if(progress>.38 && progress<.65){
        const hand=d.life.lead===d.life.left?"left":"right";
        const point=d.vrm.scene.getObjectByName("Portrait · hair and metalwork").worldToLocal(xyz(hand+"IndexDistal"));
        const target=point.clone().set((id==="lin"?28:25)*(hand==="left"?1:-1),
          id==="lin"?-90:id==="nuan"?-81:-85,id==="lin"?100:id==="nuan"?89:92);
        chinError=Math.max(chinError,point.distanceTo(target));
        chinTime+=dt;
      }
    }
    if(i===onset+1 && prior!==d.dialogueContext().beat)throw Error("Premature movement record");
  }
  const context=d.dialogueContext();
  return {task,beat,goal,actual:context.beat,move:context.movement,head,advance,step,gap,tips,closure,chinTime,chinError,elbow,speed,spin,eyegap,snap};
}
function boundaries(){
  const d=window.d;
  const tick=n=>{while(n-->0)frame(1/30)};
  const check=(ok,key)=>{if(!ok)throw Error(key)};
  const plan={goal:"出主意",beat:"掌心"};
  const cue={tone:"认真",expression:"neutral",emotion:"calm",intensity:.57,
    motion:{gesture:"still"},read_ms:3000,intent:plan};
  d.resetMotion();
  d.receive("quiet",true);
  d.consider({goal:"安静",beat:"小欢呼"});
  tick(30);check(!d.intent.task && !d.life.name && !d.inflection.lip,"quiet");
  d.deliver({...cue,silence:true,rest:true},false);
  tick(20);check(d.quietCompany && !d.intent && d.life.mode==="hold","silence");
  for(const audible of [true,false]){
    d.resetMotion();d.receive("attentive");
    d.consider(plan);tick(23);
    const started=d.intent, wristTime=d.life.start;
    d.setSpeaking(audible);d.setMouthEnergy(audible?.35:0);
    d.deliver(cue,audible);tick(11);
    d.deliver({...cue,index:1,tone:"会心"},audible);tick(9);
    check(d.intent===started && d.life.start===wristTime && d.life.direction===started,"no repeat");
    check(audible?d.mouthSmooth>.1:d.mouthSmooth===0,"mouth timing");
  }
  d.resetMotion();d.setThinking(true);d.receive("attentive");
  d.consider({goal:"查证",beat:"思量"});tick(30);
  const hand=d.life.name;
  d.finishConsideration();tick(2);check(hand && d.life.name===hand && !d.thinking,"offer eased");
  tick(116);check(!d.life.name && !d.receipt && !d.intent && !d.thinking,"offer ended");
  d.resetMotion();d.receive("attentive");
  d.consider({goal:"倾听",beat:"侧耳",avoid:["推镜","托腮","合掌","掌心","轻按心口"]});
  check(d.life.skip.has("nudge") && d.life.restHands,"respect idle requests");
  d.finishConsideration();tick(300);check(!d.life.name,"quiet hands");
  d.resetMotion();d.receive("attentive");d.consider({...plan,listen:false});
  check(!d.life.restHands && !d.life.skip.size,"release idle requests");
  tick(36);
  d._react({zone:"hand",part:"arm",region:"palm",side:"right"});
  tick(17);check(!d.intent && d.touch && !d.life.name,"taps win");
  d.deliver(cue,false);check(!d.intent,"cancelled task replayed");
  d.resetMotion();d.receive("attentive");
  d.consider({goal:"查证",beat:"对照"});
  tick(14);d.consider(plan);tick(32);check(d.life.name==="inviteWord","replaced pending consultation");
  d.setBreathingSync({phase:"inhale",level:.2});
  tick(20);check(!d.intent && !d.life.name,"inhalation");
  d.setBreathingSync(null);d.resetMotion();
  const sides=[];
  for(let i=0;i<3;i++){
    d.resetMotion();d.receive("attentive");d.consider(plan);tick(60);
    sides.push(d.intent.side);
  }
  check(sides[0]!==sides[1] && sides[1]!==sides[2],"repetition");
  d.deliver({...cue,motion:{gesture:"wave"}},false);
  tick(10);check(!d.intent && d.motion.gesture==="wave","user-selected action");
  d.resetMotion();d.receive("attentive");d.consider(plan);
  d.deliver({...cue,contact:"five"},false);tick(30);
  check(!d.intent && d.contact?.kind==="five","hand contact");
  d.resetMotion();tick(30);check(!d.intent && !d.life.name,"interruption");
  d.clearObservations();
  check(!d.dialogueContext().beat,"new room");
}
(async()=>{
  const proof=process.argv.includes("--proof")?process.argv[process.argv.indexOf("--proof")+1]:null;
  if(proof)fs.mkdirSync(proof,{recursive:true});
  const browser=await chromium.launch({channel:"chrome",args:["--enable-unsafe-swiftshader","--mute-audio"]});
  try {
    const page=await browser.newPage({viewport:{width:460,height:500}});
    const root=path.resolve(__dirname,"../frontend");
    await page.route("**/*",route=>{
      const url=new URL(route.request().url());
      if(url.pathname==="/")return route.fulfill({contentType:"text/html",body:
        '<script type="importmap">{"imports":{"three":"/vendor/three.module.min.js"}}</script>'+
        '<body style="margin:0"><div style="height:500px;width:460px"><canvas style="width:100%;height:100%"></canvas></div></body>'});
      return /^\/(js|vendor|vrm|assets)\/[a-zA-Z0-9._-]+$/.test(url.pathname)
        ?route.fulfill({path:path.join(root,url.pathname)}):route.abort();
    });
    await page.goto("http://127.0.0.1:18765/");
    await page.evaluate(async()=>{
      localStorage.setItem("feeling-resolution","native");
      const {VRMDriver}=await import("/js/vrm-driver.js");
      window.d=new VRMDriver(document.querySelector("canvas"));
      cancelAnimationFrame(d.rafId);
      d.renderer.setClearColor(0x57504d,1);
    });
    const common={"共情":["静候","侧耳","颔首","垂眸","舒肩","轻按心口"],
      "分享":["摆手","掌心"],"澄清":["托腮"],"查证":["思量","对照"],
      "庆祝":["眼亮","合掌","小欢呼"]};
    const personal={cheng:["捻衣角","拢发"],lin:["推镜","理袖口"],nuan:["打拍子","抚星坠"]};
    for(const id of Object.keys(personal)){
      await page.evaluate(load,id);
      const results=[];
      for(const [goal,beats] of Object.entries({...common,"回想":personal[id]})){
        for(const beat of beats){
          const fps=[30,20,60][results.length%3];
          const data=await page.evaluate(run,{beat,goal,proof:!!proof,fps});
          if(proof&&data.snap)fs.writeFileSync(path.join(proof,id+String(results.length).padStart(2,"0")+".png"),Buffer.from(data.snap.split(",")[1],"base64"));
          delete data.snap;results.push(data);
          if(proof)console.log(id,JSON.stringify(data,(_,v)=>typeof v==="number"?+v.toFixed(3):v));
        }
      }
      await page.evaluate(boundaries);
      for(const r of results){
        assert.equal(r.actual,r.beat);
        if(r.beat==="托腮")assert.ok(r.chinTime>.46&&r.chinError<17,JSON.stringify(r));
        if(r.beat==="合掌")assert.ok(r.closure>.001 && r.closure<.035,JSON.stringify(r));
        assert.ok(r.head>.001 && r.advance>.005,JSON.stringify(r));
        assert.ok(r.step<.01 && r.gap>.05 && r.eyegap>.046,JSON.stringify(r));
        assert.ok(r.elbow<1.04 && r.speed<2.55 && r.spin<10.6,JSON.stringify(r));
      }
      console.log(id,results.length,"checks plus handover, interrupt and protected states passed");
    }
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
