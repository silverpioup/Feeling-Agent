// End-to-end on the anonymous QA service. --web authorizes a public city
// query. Without --web the test clicks "先不查", never "联网查询".
const { chromium }=require("playwright");
const assert=require("node:assert/strict");
const root="http://127.0.0.1:18766";
const web=process.argv.includes("--web");
async function exercise(p){
  const errors=[],stream=[],sent=[];
  p.on("pageerror",e=>errors.push(e.message));
  await p.route("**/*",async r=>{
    const u=new URL(r.request().url());
    if(!["http:","https:"].includes(u.protocol))return r.continue();
    if(u.origin!==root){errors.push(u.origin);return r.abort()}
    if(u.pathname!=="/app.js")return r.continue();
    const res=await r.fetch();
    await r.fulfill({response:res,body:await res.text()+"\nwindow.qa=state"});
  });
  p.on("websocket",s=>{
    s.on("framereceived",m=>{
      const v=JSON.parse(m.payload);
      if(v.type==="error"||v.type==="audio_error")errors.push(v.message);
      if(v.type!=="chunk")stream.push(v);
    });
    s.on("framesent",m=>sent.push(JSON.parse(m.payload)));
  });
  await p.addInitScript(()=>localStorage.setItem("feeling-voice","0"));
  await p.goto(root);
  const until=(fn,arg=null,t=22000)=>p.waitForFunction(fn,arg,{timeout:t});
  await until(()=>window.qa?.socket?.ws?.readyState===1 && qa.vrm?.vrm && !qa.vrm.motion && document.querySelector("#stageLoader.hidden"));
  const ready=()=>until(()=>!qa.turn&&!qa.speaking);
  async function say(text,complete=true){
    stream.length=0;
    await p.fill("#messageInput",text);
    await p.press("#messageInput","Enter");
    if(complete)await ready();
  }
  const get=key=>stream.find(m=>m.type===key);
  const press=id=>p.evaluate(i=>document.querySelectorAll(".companion-tab")[i].click(),id);
  assert.equal(await p.isChecked("#suggestLookup"),false);
  await say("别一直点头了，手也先别动。");
  assert.ok(get("intent")?.avoid.includes("颔首") && get("intent").avoid.includes("托腮"));
  await until(()=>qa.vrm.life?.restHands);
  assert.equal(await p.evaluate(()=>qa.vrm.intent?.task||null),null);
  await say("可以自然点。我今天给院子里的小猫取了个名字叫桂圆。");
  await until(()=>!qa.vrm.life?.restHands);
  await say("还记得我给小猫取的名字吗？");
  assert.equal(get("recall")?.found,true);
  assert.equal(get("intent").goal,"回想");
  assert.match(get("reply_delta").text,/桂圆/);
  assert.equal(stream.filter(m=>m.type==="intent").length,1);
  assert.ok(stream.findIndex(m=>m.type==="intent")<stream.findIndex(m=>m.type==="performance"));
  console.log("OK  physical preference, release and grounded recall");

  // A newer turn can pre-empt inference even with voice disabled.
  await say("我有很多很多事情想请你一起整理。",false);
  await p.locator("#stopTurn").click({timeout:3000});
  await ready();
  await say("别说话，陪我看海。");
  assert.ok(get("reply_end").silent);
  await press(1);
  await say("今天上班有点累，能陪我聊聊吗？");
  await until(()=>qa.vrm.persona==="lin"&&qa.vrm.delivery&&document.querySelector("#stageLoader.hidden"));
  assert.equal(await p.evaluate(()=>qa.vrm.delivery.tone),get("performance").cue.tone);
  assert.equal(await p.evaluate(()=>!!qa.vrm.speaking),false);
  await press(0);
  await until(()=>qa.vrm.persona==="cheng"&&document.querySelector("#stageLoader.hidden"));
  console.log("OK  stop and type while the new rig is loading");

  await say("帮我查一下杭州明天的天气。");
  assert.equal(get("lookup_offer")?.query,"杭州");
  assert.equal(get("checking"),undefined);
  assert.equal(sent.filter(x=>x.lookup).length,0);
  await p.locator(".lookup-offer button").first().click();
  assert.equal(await p.inputValue("#lookupQuery"),"杭州");
  await p.fill("#lookupQuery","密码123");
  await p.click("#lookupForm [type=submit]");
  assert.equal(await p.isVisible("#lookupDialog"),true);
  assert.equal(sent.filter(x=>x.lookup).length,0);
  await p.press("#lookupQuery","Escape");
  if(await p.isVisible("#lookupDialog"))await p.click("#lookupClose");
  await p.locator(".lookup-offer button").last().click();
  assert.equal(sent.filter(x=>x.lookup).length,0);

  await p.setViewportSize({width:375,height:812});
  await p.fill("#messageInput","还没打完的话");
  await p.click("#webButton");
  await p.click("[data-kind=weather]");
  assert.equal(await p.inputValue("#lookupQuery"),"");
  await p.fill("#lookupQuery","杭州");
  const box=await p.locator("#lookupDialog").boundingBox();
  assert.ok(box.x>0&&box.x+box.width<=375&&box.y+box.height<812);
  if(web){
    stream.length=0;
    await p.click("#lookupForm [type=submit]");
    await ready();
    assert.equal(await p.inputValue("#messageInput"),"还没打完的话");
    assert.equal(get("checking").query,"杭州");
    assert.ok(get("sources").items.length,get("sources").error);
    assert.equal(sent.filter(x=>x.lookup).length,1);
    assert.deepEqual(sent.find(x=>x.lookup).lookup,{kind:"weather",query:"杭州",refresh:false,confirmed:true});
    await say("那后天呢？");
    assert.equal(get("checking"),undefined);
    assert.equal(get("sources").follow,true);
    assert.match(get("reply_delta").text,/后天/);
    await p.locator(".sources summary").last().click();
    const link=await p.locator(".sources a").last().getAttribute("href");
    assert.equal(new URL(link).hostname,"api.open-meteo.com");
    console.log("OK  authorized lookup, local follow-up and link");
  }
  assert.deepEqual(errors,[]);
  console.log("OK  consent, private input, narrow dialog and no external browser requests");
}
(async()=>{
  const cfg=await(await fetch(root+"/api/config")).json();
  assert.ok(cfg.local&&!cfg.demo_mode&&cfg.temporary_data,"Requires local mode with DB_PATH=:memory:");
  const browser=await chromium.launch({channel:"chrome",args:["--mute-audio","--enable-unsafe-swiftshader"]});
  try {await exercise(await browser.newPage({viewport:{width:1440,height:900}}))}
  finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
