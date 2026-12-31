// Use the isolated DEMO_MODE server. No scene, audio or model stubs.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

async function test(page) {
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",e=>{if(e.type()==="error") errors.push(e.text());});
  await page.route("**/app.js",async route=>{
    const r=await route.fetch();
    await route.fulfill({response:r,body:await r.text()+"\nwindow.room=state;"});
  });
  await page.goto("http://127.0.0.1:18765");
  await page.waitForFunction(()=>window.room?.vrm?.vrm && room.socket.ws.readyState===1);
  assert.ok(await page.evaluate(()=>room.config.demo_mode));
  await page.click("#expandBtn");
  await page.click("#placeBtn");
  assert.equal(await page.getAttribute('[data-motion=still]',"aria-pressed"),"true");
  await page.click('[data-motion=gentle]');
  await page.waitForFunction(()=>room.vrm.environment.visualTime>.13);
  await page.click('[data-motion=natural]');
  await page.keyboard.press("Escape");
  for(let i=0;i<3;i++) await page.click("#framingBtn");
  await page.waitForFunction(()=>room.vrm.framing==="close" && room.vrm.camDist<.6);
  await page.reload();
  await page.waitForFunction(()=>window.room?.vrm?.vrm);
  assert.equal(await page.evaluate(()=>room.vrm.environment.motion),"natural");
  await page.click("#expandBtn");
  await page.click("#placeBtn");
  if(await page.getAttribute("#qualityBtn","aria-pressed")==="true") await page.click("#qualityBtn");
  await page.keyboard.press("Escape");
  for(const place of ["lamp","sunset","morning","rain"]){
    await page.click("#placeBtn");
    await page.click(".scene-btn[data-scene="+place+"]");
    await page.waitForFunction(k=>room.vrm.environment.active?.place===k && !room.vrm.environment.previous,place);
    const stats=await page.evaluate(async()=>{
      const d=room.vrm, e=d.environment, gl=d.renderer.getContext();
      const lens=d.camera.clone(),w=d.canvas.width,h=d.canvas.height;
      // Freeze the lens and exclude the figure, shadow receiver and dust.
      // Compare the actual pixels under the silent live animation clock.
      const frame=()=>{
        const hidden=d.scene.children.filter(x=>x.visible && !x.isLight);
        hidden.forEach(x=>x.visible=false);
        try {
          e.render(lens,d.scene,0,1.36);
          const pixels=new Uint8Array(w*h*4);
          gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
          return pixels;
        } finally {hidden.forEach(x=>x.visible=true);}
      };
      const change=(a,b)=>{
        let count=0;
        for(let j=0;j<a.length;j+=4)
          if(Math.abs(a[j]-b[j])+Math.abs(a[j+1]-b[j+1])+Math.abs(a[j+2]-b[j+2])>15) count++;
        return count/(w*h);
      };
      const pause=ms=>new Promise(r=>setTimeout(r,ms));
      const phase=e.air.phase, a=frame();
      await pause(1530);
      const b=frame(),p=e.air.phase;
      document.querySelector("[data-motion=still]").click();
      await pause(280);
      const c=frame(),t=e.visualTime;
      await pause(350);
      const drift=change(c,frame());
      document.querySelector("[data-motion=natural]").click();
      return {motion:change(a,b),drift,phase:p-phase,frozen:t===e.visualTime,gl:gl.getError()};
    });
    console.log(place,stats);
    assert.ok(stats.phase>0 && stats.motion>.001 && stats.motion>stats.drift*3,place+" background");
    assert.equal(stats.gl,0);
    assert.ok(stats.frozen && stats.drift<.0005);
  }
  for(const [i,persona] of ["cheng","lin","nuan"].entries()) {
    await page.locator(".companion-tab").nth(i).click();
    await page.waitForFunction(k=>room.vrm.persona===k && room.vrm.life && !room.vrm.motion,persona);
    const detail=await page.evaluate(()=>{
      const d=room.vrm;
      let err=0;
      d.vrm.scene.traverse(m=>{
        if(!m.isSkinnedMesh) return;
        const w=m.geometry.attributes.skinWeight;
        for(let j=0;j<w.count;j++) err=Math.max(err,Math.abs(1-w.getX(j)-w.getY(j)-w.getZ(j)-w.getW(j)));
      });
      return {...d.detail,error:err,gl:d.renderer.getContext().getError()};
    });
    console.log(persona,detail);
    assert.ok(detail.face>=20000 && detail.triangles>=detail.source*5 && detail.wisps>0);
    assert.ok(detail.error<.00001 && detail.gl===0);
  }
  assert.deepEqual(errors,[]);
}

(async()=>{
  const browser=await chromium.launch({channel:"chrome",args:["--enable-unsafe-swiftshader","--mute-audio"]});
  try {
    await test(await browser.newPage({viewport:{width:960,height:540},reducedMotion:"reduce"}));
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
