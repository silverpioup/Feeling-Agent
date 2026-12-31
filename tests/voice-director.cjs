// Synthetic PCM on the real AudioContext. No microphone or inference service
// needed. Start an isolated app on 18765 with DEMO_MODE=1 and DB_PATH=:memory:.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

async function run() {
  const browser = await chromium.launch({channel:"chrome", args:["--mute-audio","--enable-unsafe-swiftshader"]});
  try{
    const page = await browser.newPage({viewport:{width:1230,height:825}});
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.route("**/app.js",async route=>{
      const response = await route.fetch();
      return route.fulfill({response,body:await response.text()+"\nwindow.actor=state; window.eventIn=handleSocketMessage; window.stopLine=interrupt;"});
    });
    await page.addInitScript(()=>localStorage.setItem("feeling-voice","1"));
    await page.goto("http://127.0.0.1:18765/");
    await page.waitForFunction(()=>window.actor?.vrm?.vrm && !actor.vrm.motion && actor.socket?.ws?.readyState===1);
    assert.ok(await page.evaluate(()=>actor.config.demo_mode));
    const motion=await page.evaluate(async ()=>{
      const d=actor.vrm;
      actor.config.local=true;
      actor.turn = {score:[], played:-1, text:"", streamText:document.createElement("span")};
      eventIn({type:"meta",scored:true, emotion:"sad",expression:"sad",intensity:.65});
      const cue1 = {tone:"心疼", index:0, expression:"sad", emotion:"sad", intensity:.65, motion:{gesture:"heart",duration:1}};
      const cue2 = {tone:"释然", index:1, expression:"warm", emotion:"warm", intensity:.46, motion:{gesture:"still",duration:1}};
      for(const cue of [cue1,cue2]) eventIn({type:"performance",cue,audible:true});
      if (d.delivery) throw Error("Acted while packet was still in flight");
      eventIn({type:"header",sample_rate:24000});
      const sample = new Int16Array(24000);
      for(let i=0;i<sample.length;i++)sample[i]=800*Math.sin(2*Math.PI*i/60);
      const data=btoa(String.fromCharCode(...new Uint8Array(sample.buffer)));
      for(const cue of [cue1,cue2]) eventIn({type:"chunk",cue,data,gap_ms:cue.index?400:0, energy:Array(25).fill(.65),
        hz:Array.from({length:25},(_,i)=>i<5?150:cue.index?118:199),
        visemes:Array(25).fill(cue.index?[0,0,1,0,0]:[1,0,0,0,0])});
      const {ctx,chunks} = actor.player;
      const start=chunks[0].start;
      const at=async seconds=>{
        while(ctx.currentTime-start < seconds+(ctx.outputLatency||0)) await new Promise(requestAnimationFrame);
        return [d.delivery?.tone,d.mouthSmooth,d.mouthShape?.indexOf(Math.max(...(d.mouthShape || [0]))), d.delivery?.lift];
      };
      const first=await at(.58);
      const gap=await at(1.24);
      const next=await at(1.94);
      stopLine();
      eventIn({type:"chunk",data,cue:cue1,energy:[1]});
      await new Promise(r=>setTimeout(r,190));
      return {first, gap, next, stopped:!d.speaking && !d.delivery && !actor.player.cues.length && !d.mouthSmooth};
    });
    console.log(motion);
    assert.equal(motion.first[0],"心疼");
    assert.ok(motion.first[1]>.47 && motion.first[2]===0);
    assert.ok(motion.gap[1]<.12);
    assert.ok(motion.next[0]==="释然" && motion.next[2]===2);
    assert.ok(motion.first[3]>.02 && motion.next[3]<-.09);
    assert.ok(motion.stopped);
    const end = await page.evaluate(async()=>{
      const d=actor.vrm;
      d.deliver({tone:"惊喜", expression:"surprise", emotion:"surprise", intensity:.58,
        read_ms:3200, motion:{gesture:"still"}},false);
      const start=d.elapsed;
      let opened=0;
      while(d.elapsed-start<1.16){
        opened=Math.max(opened,d.faceWeights.MTH_SURPRISED || 0);
        await new Promise(requestAnimationFrame);
      }
      return {opened, jaw:d.faceWeights.MTH_SURPRISED, smile:d.faceWeights.MTH_UP};
    });
    assert.ok(end.opened>.11 && end.jaw<.025 && end.smile>.22, JSON.stringify(end));
    const follow = await page.evaluate(async()=>{
      const d=actor.vrm;
      const play=(tone,index,care=false)=>d.deliver({
        tone,index,care,intensity:.6,read_ms:2300,emotion:care?"sad":"warm",
        expression:care?"sad":"warm",motion:{gesture:"still"}
      },false);
      async function tick(){
        const start=d.elapsed;
        while(d.elapsed===start)await new Promise(requestAnimationFrame);
        return d.delivery.smile;
      }
      // Same-turn joy should last through the next intake of breath.
      play("会心",1);
      const second=await tick();
      play("高兴",0);
      play("心疼",1,true);
      const care=await tick();
      play("高兴",0);
      play("会心",0);
      return {second,care,newTurn:d.delivery.afterJoy};
    });
    assert.ok(follow.second>.35 && !follow.care && !follow.newTurn,JSON.stringify(follow));
    const curves = await page.evaluate(async()=>{
      const {StreamPlayer} = await import("/js/audio-player.js");
      const player = new StreamPlayer();
      player.ctx = {state:"running"};
      player.playing = true;
      player.timeline = [
        {t0:1,until:1.04,energy:.86,hz:212,shape:[1,0,0,0,0]},
        {t0:1.04,until:1.08,energy:.64,hz:204,shape:[0,1,0,0,0]},
        {t0:1.08,until:1.12,energy:0,hz:0,shape:[0,0,0,0,0]},
        {t0:1.20,until:1.24,energy:.85,hz:223,shape:[0,0,0,1,0]}
      ];
      return [1.02,1.03,1.04,1.05,1.06,1.079,1.081,1.15,1.202].map(t=>{
        player.audibleTime = () => t-.026;
        const f = player.sample();
        return f ? [+f.shape[1].toFixed(2),+f.energy.toFixed(3)] : null;
      });
    });
    assert.deepEqual(curves,[[0,.86],[.25,.805],[.5,.75],[.75,.695],[1,.64],[1,.64],[0,0],null,[0,.85]]);
    const timing = await page.evaluate(async()=>{
      const {StreamPlayer} = await import("/js/audio-player.js");
      // Short first blocks observed during live local voice auditions.
      return [[.08,.156],[.16,.313],[.20,.141],[.28,.438],[.36,.156],[.44,.203]].map(([length,arrival])=>{
        const p=new StreamPlayer();
        p.playing=true;
        p.room={input:{}};
        p.ctx={
          currentTime:0,
          createBuffer:(_,n)=>({getChannelData:()=>new Float32Array(n)}),
          createBufferSource:()=>({connect(){}, start(){}})
        };
        p.feed(new Uint8Array(Math.round(48000*length)),[.1],{cue:{tone:"倾听"}});
        p.ctx.currentTime=arrival;
        p.feed(new Uint8Array(24000),[.65]);
        const [a,b]=p.chunks;
        return [a.start,b.start-a.start-length,p.cues[0].start-a.start,p.timeline[0].t0-a.start];
      });
    });
    for(const [first,gap,face,mouth] of timing){
      assert.ok(first<=.22 && first>=.06);
      assert.ok(Math.abs(gap)<1e-6 && !face && !mouth);
    }
    assert.equal(timing.at(-1)[0],.06);
    const rooms = await page.evaluate(async()=>{
      const {DialogueRoom} = await import("/js/ambience.js");
      const result = {};
      for(const place of ["lamp","sunset","morning","rain"]){
        for(const frame of ["close","half"]){
          const ctx = new OfflineAudioContext(2,24000,24000);
          const room = new DialogueRoom(ctx,ctx.destination);
          room.setPerspective(place,frame);
          const source=ctx.createBufferSource();
          source.buffer=ctx.createBuffer(1,24000,24000);
          source.buffer.getChannelData(0)[0]=.42;
          source.connect(room.input);
          source.start(0);
          const buffer=await ctx.startRendering();
          const l=buffer.getChannelData(0),r=buffer.getChannelData(1);
          let early=0,tail=0,peak=0;
          for(let i=0;i<l.length;i++){
            peak=Math.max(peak,Math.abs(l[i]),Math.abs(r[i]));
            if (i<2880) early+=(l[i]-r[i])**2;
            if (i>13200) tail+=l[i]**2+r[i]**2;
          }
          result[place+frame]={early,tail,peak,direct:[l[0],r[0]]};
          room.close();
        }
      }
      return result;
    });
    for(const name of ["lamp","sunset","morning","rain"]){
      const close=rooms[name+"close"],far=rooms[name+"half"];
      // Direct path arrives in the first sample, in phase on both sides.
      assert.deepEqual(close.direct,far.direct);
      assert.equal(close.direct[0],close.direct[1]);
      assert.ok(close.direct[0]>.35 && far.peak<.46);
      assert.ok(far.early>close.early*3 && close.early>1e-7);
      assert.ok(far.tail<1e-10 && close.tail<1e-10);
    }
    assert.ok(rooms.lampclose.early > 5*rooms.sunsetclose.early);
    console.log("Room direct",rooms.lampclose.direct[0],"spatial energy",rooms.lampclose.early,rooms.sunsetclose.early);
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
}
run().catch(err=>{console.error(err);process.exitCode=1});
