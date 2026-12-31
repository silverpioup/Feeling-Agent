/**
 * Disposable end-to-end tests. Start the application on 18766 with
 * DB_PATH=:memory: and -Mode local. --speech and --dialogue use real models.
 * Neither mode uses an external endpoint, a stored chat or a physical mic.
 */
const { chromium } = require("playwright");
const assert = require("node:assert/strict");

const root = "http://127.0.0.1:18766";
const speech = process.argv.includes("--speech");
const chat = process.argv.includes("--dialogue");

async function exercise(page) {
  const external = [], errors = [], track = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => {if (m.type() === "error") errors.push(m.text().slice(0, 140));});
  await page.route("**/*", async r => {
    const url = new URL(r.request().url());
    if (!["http:","https:"].includes(url.protocol)) return r.continue();
    if (url.origin !== root) {
      external.push(url.origin);
      return r.abort();
    }
    if (url.pathname !== "/app.js") return r.continue();
    const response = await r.fetch();
    await r.fulfill({response, body: await response.text()+"\nwindow.actor = state;\n"});
  });
  page.on("websocket", socket => socket.on("framereceived", frame => {
    const msg = JSON.parse(frame.payload);
    if (msg.type === "error" || msg.type === "audio_error") errors.push(msg.message);
    if (!["pong","hello"].includes(msg.type)) track.push(msg);
  }));
  await page.addInitScript(enabled => {
    localStorage.setItem("feeling-voice", enabled?"1":"0");
  }, speech);
  const pause = t => page.waitForTimeout(t);
  const wait = (condition,arg=null,t=18000) => page.waitForFunction(condition,arg,{timeout:t});
  const history = () => page.evaluate(async () => (await fetch("/api/sessions/"+actor.sessionId+"/messages")).json());
  await page.goto(root);
  await wait(()=>window.actor?.vrm?.vrm && actor.socket?.ws?.readyState===1 && actor.sessionId &&
    document.querySelector("#stageLoader.hidden") && !actor.vrm.motion);
  const send = async (words,complete=true)=>{
    const old = await page.evaluate(()=>actor.turnId);
    const box = page.locator("#composer textarea");
    await box.fill(words);
    await box.press("Enter");
    await wait(n=>actor.turnId===n+1,old);
    if(complete)await wait(()=>!actor.turn && !actor.turnActive && !actor.speaking,null,130000);
  };
  const switchTo = async(id,index)=>{
    await page.locator(".companion-tab").nth(index).click();
    await wait(k=>actor.personaId===k && actor.vrm.persona===k &&
      !actor.vrm.environment.previous && !actor.vrm.motion && document.querySelector("#stageLoader.hidden"),id);
    await pause(280);
  };

  await send("记住，以后我说‘靠岸’，就陪我看海，别说话。");
  await page.locator(".agent-strip").waitFor({timeout:4000});
  assert.equal(await page.evaluate(()=>actor.scene),"lamp");
  await page.evaluate(()=>{
    window.prevSession=actor.sessionId;
    window.prevWs=actor.socket.ws;
    prevWs.close();
  });
  await wait(()=>actor.socket.ws!==prevWs && actor.socket.ws.readyState===1 && actor.turnId===0);
  await pause(220);
  assert.equal(await page.evaluate(()=>actor.sessionId===prevSession && actor.socket.sessionId===prevSession),true);
  await switchTo("lin",1);
  await send("靠岸。");
  await wait(()=>actor.vrm.quietCompany && actor.vrm.focusBeat?.name==="beacon" && actor.vrm.focusBeat.peek>.67 && actor.vrm.life.mode==="hold");
  assert.equal(await page.evaluate(()=>actor.vrm.dialogueContext().gaze),"beacon");
  const pose=await page.evaluate(()=>[actor.scene,actor.vrm.life.mode,actor.player.playing,
    document.querySelectorAll(".stream-cursor").length]);
  assert.deepEqual(pose,["sunset","hold",false,0]);
  assert.equal(track.filter(m=>["chunk","reply_delta"].includes(m.type)).length,0);
  assert.deepEqual((await history()).map(m=>[m.role,m.persona]),[["user","cheng"],["user","lin"]]);
  await page.click("#tabNotebook");
  await page.locator(".fact-del").click();
  await wait(()=>!document.querySelector(".fact-chip"));
  assert.equal(await page.evaluate(async()=>(await (await fetch("/api/memory/facts?session_id="+actor.sessionId)).json()).length),0);
  await page.click("#tabChat");
  await send("我们一起回到书房坐一会儿，先别说话。");
  await wait(()=>actor.vrm.quietCompany && actor.vrm.focusBeat?.name==="cat" && actor.vrm.focusBeat.peek>.6);
  assert.deepEqual(errors,[]);
  assert.equal(await page.evaluate(()=>actor.vrm.dialogueContext().gaze),"cat");
  console.log("OK  notebook, reconnect, switch, silent company, shared attention");


  if(process.argv.includes("--hands")) {
    const actions=[["能一起击个掌吗？","five"],["碰拳！","fist"],["牵一会儿手。","hold"],["可以给我个抱抱吗？","hug"]];
    for (const [who,idx] of [["cheng",0],["nuan",2],["lin",1]]) {
      await switchTo(who,idx);
      for(const [words,key] of actions) {
        track.length=0;
        await send("别说话。"+words);
        await wait(k=>actor.vrm.contact?.kind===k && actor.vrm.contact.amount>.97,key,6500);
        await pause(226);
        const [x,y,part] = await page.evaluate(()=>{
          const d=actor.vrm,r=d.canvas.getBoundingClientRect(),side=d.contact.side;
          const project=joint=>{
            const bone=d.bones.get(side+joint).node;
            return bone.getWorldPosition(bone.position.clone()).project(d.camera);
          };
          const p=project("Hand").lerp(project("MiddleProximal"),.73);
          const old=d.pointerNdc;d.pointerNdc=p;
          const part=d._pick()?.zone;d.pointerNdc=old;
          return [r.left+(p.x+1)*r.width/2,r.top+(1-p.y)*r.height/2,part];
        });
        assert.equal(part,"hand",who+" "+key+" palm at "+x+" "+y);
        await page.mouse.move(x,y); await page.mouse.down();
        await wait(k=>actor.vrm.lastContact?.key===k && actor.vrm.contact?.met!==null,key,950);
        if(["hold","hug"].includes(key)){
          await wait(()=>actor.vrm.contact?.grip>.96,null,2000);
          assert.ok(await page.evaluate(()=>actor.vrm.contact.pointer!==null && actor.vrm.contact.eyes>.48));
        }
        await page.mouse.up();
        await wait(()=>!actor.vrm.contact,null,3800);
        assert.equal(track.filter(m=>["chunk","reply_delta"].includes(m.type)).length,0);
      }
      console.log("OK  four silent contacts, press, release",who);
    }
  }

  const ready = async (capabilities) => {
    await page.waitForFunction(async flags=>{
      const h=await(await fetch("/api/health")).json();
      if (flags.includes("voice") && h.tts.tts!=="ready")return false;
      if (flags.includes("chat") && !h.providers.some(row=>row.provider==="local" && row.ready))return false;
      return true;
    },capabilities,{timeout:150000,polling:570});
  };
  if(speech){
    await ready(["voice"]);
    const before = (await history()).length;
    for (const [who,idx] of [["lin",1],["cheng",0],["nuan",2]]) {
      if(idx!==1)await switchTo(who,idx);
      await page.click("#settingsButton");
      await page.click("#previewVoice");
      await page.click("#drawerClose");
      await wait(()=>actor.speaking && actor.player.playing,null,60000);
      const motion=await page.evaluate(async()=>{
        const poses=new Set(), started=performance.now();
        let mouth=0, raised=0, pitch=0;
        while(actor.player.playing && performance.now()-started<30000){
          const d=actor.vrm;
          if(d.delivery?.tone)poses.add(d.delivery.tone);
          mouth=Math.max(mouth,d.mouthSmooth);
          pitch=Math.max(pitch,d.hz||0);
          raised=Math.max(raised,Math.abs(d.delivery?.lift||0));
          await new Promise(requestAnimationFrame);
        }
        return {poses:[...poses],mouth,pitch,raised,finished:!actor.turn && !actor.speaking};
      });
      assert.ok(motion.mouth>.1 && motion.pitch>55 && motion.raised>.009 && motion.finished);
      assert.equal(motion.poses.length,2);
      console.log("OK  audible expressions",who,motion.poses,motion.mouth.toFixed(2),Math.round(motion.pitch));
    }
    assert.equal(before,(await history()).length,"sound checks must stay private");
    assert.deepEqual(errors,[]);

    // Interrupt playback, before and after the first audible packet.
    await page.click("#settingsButton");
    for(const phase of ["waiting","speaking"]){
      await page.click("#previewVoice");
      if(phase==="speaking")await wait(()=>actor.speaking);
      await page.click("#previewVoice");
      await pause(420);
      assert.ok(await page.evaluate(()=>!actor.turn&&!actor.speaking&&!actor.player.playing&&!actor.vrm.delivery));
    }
    await page.click("#drawerClose");
    console.log("OK  cancel before and during playback");
  }
  if(chat) {
    await ready(["chat"]);
    await switchTo("cheng",0);
    track.length=0;
    await send("我的猫昨天去世了。我只想说说，别给建议。");
    const score=track.filter(m=>m.type==="performance").map(m=>m.cue);
    const answer=track.filter(m=>m.type==="reply_delta").map(m=>m.text).join("");
    assert.ok(answer && !/[?？]/.test(answer));
    assert.ok(score.length>0 && score.every(q=>q.rest && !["会心","打趣","惊喜","高兴","招呼"].includes(q.tone)));
    assert.equal(track.some(m=>m.type==="chunk" && m.hz && m.visemes),speech);
    console.log("OK  difficult news",score.map(cue=>cue.tone));
    track.length=0;
    await send("正常聊吧，这句只用文字。能整理一下你的发簪吗？");
    assert.ok(track.some(m=>m.type==="performance" && m.cue.ornament));
    assert.ok(!track.some(m=>m.type==="chunk" || m.type==="header"));
    await wait(()=>actor.vrm.life?.name==="pin" && actor.vrm.life.amount>.6);
    await wait(()=>actor.vrm.dialogueContext().movement==="pin");
    console.log("OK  explicit prop gesture, one-turn text only");
    track.length=0;
    await send("你刚才在做什么？这句只用文字。");
    const remembered=track.filter(m=>m.type==="reply_delta").map(m=>m.text).join("");
    assert.match(remembered,/发簪|花簪|簪子|茉莉|发饰|发卡/);
    console.log("OK  last action recall");
    if(process.argv.includes("--room")){
      await page.evaluate(()=>document.querySelector(".scene-btn[data-scene=lamp]").click());
      await wait(()=>actor.scene==="lamp" && actor.vrm.dialogueContext().lamp==="bright");
      track.length=0;
      await send("把台灯调暗一点，不用说话。");
      await wait(()=>actor.vrm.air.bulb<.21);
      assert.ok(!track.some(m=>["chunk","reply_delta"].includes(m.type)));
      track.length=0;
      await send("正常聊吧，这句只用文字。帮我把台灯调亮一点。");
      assert.ok(track.some(m=>m.type==="performance" && m.cue.lamp==="bright"));
      await wait(()=>actor.vrm.air.bulb>.984);
      track.length=0;
      await send("带我看看你喜欢的角落吧，只用文字回答。");
      const look=track.find(m=>m.type==="performance" && m.cue?.look?.tour)?.cue.look;
      const line=track.filter(m=>m.type==="reply_delta").map(m=>m.text).join("");
      const motion=track.filter(m=>m.type==="performance").map(m=>[m.cue.tone,m.cue.motion?.gesture]);
      assert.ok(look && ["cat","lamp"].includes(look.name),JSON.stringify({line,motion}));
      await wait(key=>actor.vrm.dialogueContext().gaze===key && actor.vrm.presentation?.weight>.9,look.name);
      await send("好，我们继续聊天吧。只要回一句就好。只用文字。");
      await wait(()=>!actor.vrm.presentation);
      console.log("OK  guided view and virtual lamp",look.name);
    }
    if(speech){
      // Bare "只用文字" is sticky, unlike "这句只用文字". A figure
      // of speech such as "想听听" must not unmute someone in public.
      if(process.argv.includes("--room")){
        track.length=0;
        await send("想听听你的看法，什么颜色好看？");
        assert.ok(track.some(m=>m.type==="reply_delta"));
        assert.ok(!track.some(m=>m.type==="chunk" || m.type==="header"));
        console.log("OK  sticky privacy boundary");
      }
      await send("恢复语音。想听听你说说，你为什么喜欢收集车票？",false);
      await wait(()=>actor.speaking);
      await page.click("#soundToggle");
      await wait(()=>!actor.turn && !actor.speaking && !actor.player.playing);
      await pause(500);
      assert.ok(await page.evaluate(()=>!actor.speaking && actor.player.timeline.length===0));
      console.log("OK  mute live answer");
    }
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
  console.log("OK  no external browser requests");
}

(async()=>{
  const config=await(await fetch(root+"/api/config")).json();
  assert.ok(config.temporary_data && config.local && !config.demo_mode,
    "Run a separate local server on 18766 with DB_PATH=:memory:");
  const browser=await chromium.launch({channel:"chrome",args:["--enable-unsafe-swiftshader"]});
  try {await exercise(await browser.newPage({viewport:{width:1440,height:900}}));}
  finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
