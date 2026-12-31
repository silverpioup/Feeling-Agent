// Run on the isolated DEMO_MODE=1 app on port 18765 with node tests/world-browser.cjs.
const assert = require("node:assert/strict");
const {chromium} = require("playwright");

async function test(page) {
  const errors = [];
  page.on("pageerror", err=>errors.push(err.message));
  page.on("console", msg=>{if(msg.type()==="error") errors.push(msg.text());});
  page.on("response", r=>{if(r.status()>=400) errors.push(r.status()+" "+r.url());});
  await page.route("**/app.js", async route=>{
    const response = await route.fetch();
    await route.fulfill({response, body: await response.text()+"\nwindow.room = state;"});
  });
  await page.goto("http://127.0.0.1:18765");
  await page.waitForFunction(()=>window.room?.socket?.ws?.readyState===1);
  assert.ok(await page.evaluate(()=>room.config.demo_mode));
  await page.click("#soundToggle");
  await page.click("#expandBtn");
  await page.setViewportSize({width:1280,height:720});
  await page.waitForFunction(()=>room.vrm.canvas.width===3840 && room.vrm.canvas.height===2160);
  await page.click("#framingBtn");
  await page.click("#framingBtn");
  await page.click("#ambienceBtn");
  const active = key=>page.waitForFunction(key=>{
    const d=room.vrm, env=d.environment;
    return env.active?.place===key && !env.previous && env.uniforms.strength.value>0
      && Math.abs(d.camDistTarget-d.camDist)<.018;
  },key);
  for(const place of ["lamp","morning","rain","sunset"]) {
    await page.click("#placeBtn");
    await page.click('[data-scene="'+place+'"].scene-btn');
    await active(place);
    const stats = await page.evaluate(()=>{
      const d=room.vrm, e=d.environment, sizes=[];
      e.active.scene.traverseVisible(o=>{ if(o.isMesh) sizes.push(o.geometry.attributes.position.count); });
      return {visibleMeshes:sizes.length,vertices:sizes.reduce((a,b)=>a+b,0),
        pixels:[e.target.width,e.target.height],depth:e.target.depthTexture.isDepthTexture,
        gl:d.renderer.getContext().getError(),
        synced:Math.abs(room.ambience.worldTime()-e.time)<.35, time:e.time};
    });
    console.log(place,stats);
    assert.equal(stats.gl,0);
    assert.deepEqual(stats.pixels,[3840,2160]);
    assert.ok(stats.depth && stats.synced && stats.visibleMeshes>3 && stats.vertices>5000);
    // Project two points on the optical axis at different depths. Their separation
    // must change with a physical camera orbit even while the figure stays centred.
    await page.mouse.move(522,311);
    await page.mouse.down();
    await page.mouse.move(659,347,{steps:4});
    await page.mouse.up();
    await page.waitForFunction(t=>room.vrm.environment.time>t+.25 && room.vrm.camYaw<-.4,stats.time);
    const delta=await page.evaluate(()=>{
      const d=room.vrm;
      const project = z=>d.camera.position.clone().set(0,d.camLookY,z).project(d.camera).x;
      return Math.abs(project(-1)-project(-6));
    });
    assert.ok(delta>.15,place+" parallax");
    await page.mouse.dblclick(77,331);
    await page.waitForFunction(()=>Math.abs(room.vrm.camYaw)<.01);
  }
  await page.click("#placeBtn");
  await page.click("#qualityBtn");
  await page.waitForFunction(()=>room.vrm.environment.target.width===1280);
  const pending=page.waitForEvent("download");
  await page.click("#stillBtn");
  const still = await pending;
  const png = require("node:fs").readFileSync(await still.path());
  assert.equal(png.toString("ascii",1,4),"PNG");
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[3840,2160]);
  assert.deepEqual(await page.evaluate(()=>[room.vrm.canvas.width,room.vrm.canvas.height,
    room.vrm.environment.target.width,room.vrm.environment.target.height]),[1280,720,1280,720]);
  await page.click("#placeBtn");
  await page.click("#qualityBtn");
  await page.keyboard.press("Escape");
  await page.click("#ambienceBtn");
  // Resolve only the last request when another room is still loading.
  await page.evaluate(()=>{for(const s of ["lamp","rain","morning","lamp","morning"]){
    document.querySelector('.scene-btn[data-scene="'+s+'"]').click();
  }});
  await active("morning");
  await page.fill("#messageInput","我想安静一会儿。");
  await page.click("#sendButton");
  await page.waitForFunction(()=>!room.turnActive && document.querySelector(".stream-text")?.textContent.length);
  assert.ok(await page.isVisible(".stream-text"));
  for(const [width,height] of [[390,844],[360,640],[720,370],[1366,768]]) {
    await page.setViewportSize({width,height});
    for(const id of ["messageInput","voiceButton","sendButton","expandBtn","focusChat"]) {
      const box=await page.locator("#"+id).boundingBox();
      assert.ok(box && box.width>30 && box.y>=0 && box.x>=0 && box.x+box.width<=width+1 && box.y+box.height<=height+1, id+" "+width);
    }
  }
  await page.fill("#messageInput","尚未发送");
  await page.click("#focusChat");
  assert.equal(await page.isVisible("#composer"),false);
  await page.keyboard.press("Escape");
  assert.equal(await page.inputValue("#messageInput"),"尚未发送");
  assert.ok(await page.isVisible("#composer"));
  assert.deepEqual(errors,[]);
}

(async()=>{
  const browser=await chromium.launch({channel:"chrome",args:["--enable-unsafe-swiftshader","--mute-audio"]});
  try {
    await test(await browser.newPage({viewport:{width:1280,height:800}}));
    console.log("Four 3D rooms and immersive chat passed");
  } finally {await browser.close();}
})().catch(e=>{console.error(e); process.exitCode=1;});
