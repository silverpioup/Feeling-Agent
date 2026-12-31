// Run against a local, isolated DEMO_MODE=1 instance with a temporary DB.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

async function verifyTouch(page, id) {
  // Keep the rig still while testing small targets. Project the actual posed
  // bones, including a sleeve in front of the chest and a raised palm.
  const results = await page.evaluate(() => {
    const d = app.vrm;
    const pos = name => {
      const bone = d.bones.get(name).node;
      return bone.getWorldPosition(bone.position.clone());
    };
    const hit = (name, dx = 0, dy = 0, dz = 0) => {
      const p = pos(name);
      p.x += dx; p.y += dy; p.z += dz;
      p.project(d.camera);
      d.pointerNdc.x = p.x;
      d.pointerNdc.y = p.y;
      return d._pick();
    };
    const advance = frames => {
      for (let i = 0; i < frames; i++) {
        d.elapsed += 1 / 60;
        d._animate(1 / 60);
      }
      d.vrm.scene.updateMatrixWorld(true);
    };
    const reset = () => {
      d.resetMotion();
      d.setEmotion("warm", .55);
      d.elapsed = 0;
      d.blinkTimer = 5;
      d.pointerNdc.x = d.pointerNdc.y = 0;
      d.camYaw = d.camYawTarget = 0;
      d.camDist = d.camDistTarget;
      d.camLookY = d.camLookYTarget;
      d._updateCamera(0);
      d.camera.updateMatrixWorld();
      d._animate(0);
      d.vrm.scene.updateMatrixWorld(true);
    };
    const zones = [];
    reset();
    for (const side of ["left", "right"]) {
      const s = side === "left" ? 1 : -1;
      for (const [bone, dx, dy, dz] of [
        ["Eye", .018, 0, .051], ["Eye", .017, -.028, .048], ["Eye", .06, -.011, .03],
        ["UpperArm", .019, -.030], ["LowerArm", 0, 0],
        ["Hand", 0, -.029], ["LowerLeg", 0, 0], ["Foot", 0, -.032],
      ]) {
        const h = hit(side + bone, s * dx, dy, dz);
        zones.push(h?.side + "-" + h?.zone);
      }
    }
    const center = [hit("head", .031, .135), hit("leftEye", -.017, -.03, .066),
      hit("upperChest"), hit("spine", 0, .017)].map(h => h?.zone);
    reset();
    d.setSpeaking(true);
    d.setMouthEnergy(.7);
    d._react({ part: "face", zone: "cheek", side: "right" });
    advance(Math.round(60 * d.touch.duration * .2));
    const morph = key => {
      const { weights, i } = d.channels.get(key)[0];
      return weights[i];
    };
    const wink = [morph("EYE_CLOSE_R"), morph("EYE_CLOSE_L"), d.blush.value, d.mouthSmooth];
    reset();
    const support = pos("leftFoot"), start = pos("rightFoot");
    d._react({ part: "leg", zone: "knee", side: "right" });
    advance(Math.round(60 * d.touch.duration * .48));
    const lift = pos("rightFoot").y - start.y;
    const drift = pos("leftFoot").distanceTo(support);
    reset();
    d.camYaw = d.camYawTarget = -.52;
    d._updateCamera(0);
    d.camera.updateMatrixWorld();
    d._react({ part: "arm", zone: "hand", side: "left" });
    advance(41);
    const raised = hit("leftHand");
    let maxJump = 0, last = pos("leftHand");
    d._react({ part: "arm", zone: "hand", side: "right" });
    for (let i = 0; i < 34; i++) {
      advance(1);
      const next = pos("leftHand");
      maxJump = Math.max(maxJump, last.distanceTo(next));
      last = next;
    }
    reset();
    const p = pos("leftHand");
    p.y -= .03;
    p.project(d.camera);
    const box = d.canvas.getBoundingClientRect();
    return { zones, center, wink, lift, drift, raised, maxJump,
      x: box.left + (1 + p.x) * box.width / 2, y: box.top + (1 - p.y) * box.height / 2 };
  });
  assert.deepEqual(results.zones, ["left", "right"].flatMap(side =>
    ["eye", "cheek", "hair", "shoulder", "forearm", "hand", "knee", "foot"].map(zone => side + "-" + zone)), id);
  assert.deepEqual(results.center, ["crown", "nose", "chest", "waist"], id);
  const [wink, other, blush, mouth] = results.wink;
  assert.ok(wink > .9 && other < .05 && blush > .08 && mouth > .6, id + " wink / speech");
  assert.ok(results.lift > .04 && results.drift < .012, id + " stance");
  const { region, ...raised } = results.raised;
  assert.deepEqual(raised, { part: "arm", zone: "hand", side: "left" }, id);
  assert.ok(["wrist", "palm", "thumb", "fingers", "fingertips"].includes(region), id + " raised hand region");
  assert.ok(results.maxJump < .06, id + " arm transition");
  await page.mouse.dblclick(results.x, results.y, { delay: 35 });
  assert.deepEqual(await page.evaluate(() => [app.vrm.touch?.zone, app.vrm.touch?.repeat]), ["hand", 1], id);
  const arms = await page.evaluate(() => {
    const d = app.vrm;
    for (let i = 0; i < 46; i++) { d.elapsed += 1 / 60; d._animate(1 / 60); }
    return [d.arms.left.pose, d.arms.right.pose];
  });
  assert.deepEqual(arms, id === "nuan" ? ["wave", "wave"] : [id === "lin" ? "bump" : "wave", null], id);
  await page.waitForFunction(() => !document.querySelector(".touch-ring"));
}

async function verify(page) {
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  // Instrument only the test page. No app globals are exposed in production.
  await page.route("**/app.js", async route => {
    const response = await route.fetch();
    const body = await response.text() + "\nwindow.app = state; window.inject = handleSocketMessage;";
    await route.fulfill({ response, body });
  });
  await page.goto("http://127.0.0.1:18765");
  await page.waitForFunction(() => window.app?.socket?.ws?.readyState === 1);
  assert.ok(await page.evaluate(() => app.config.demo_mode));
  await page.click("#soundToggle");
  for (const id of ["cheng", "lin", "nuan"]) {
    await page.locator(".companion-tab").nth(["cheng", "lin", "nuan"].indexOf(id)).click();
    await page.waitForSelector("#stageLoader.hidden", { state: "attached" });
    await page.waitForFunction(() => document.querySelector("#stageLoader").matches(".hidden") &&
      getComputedStyle(document.querySelector("#stageLoader")).opacity === "0");
    const stats = await page.evaluate(() => {
      const d = app.vrm;
      d.resetMotion();
      d.blinkTimer = 4;
      d._animate(0);
      const before = [...d.bones.values()].map(({ node }) => node.rotation.x);
      const joints = Object.fromEntries([...d.bones.keys()].map(key => [key, [6, 0, 0]]));
      d.perform({ gesture: "still", joints, face: { BRW_ANGRY: 1, EYE_CLOSE_L: 1, MTH_O: 1 } });
      d.motion.start -= .8;
      d._animate(0);
      const moved = [...d.bones.values()].filter(({ node }, i) => Math.abs(node.rotation.x - before[i]) > .09);
      for (let i = 0; i < 20; i++) d._animate(.03);
      const face = ["BRW_ANGRY", "EYE_CLOSE_L", "MTH_O"].map(key => {
        const { weights, i } = d.channels.get(key)[0];
        return weights[i];
      });
      // Exercise every named morph against real SkinnedMesh weights.
      d.setEmotion("calm", 0);
      for (const [key, binds] of d.channels) {
        d.motion.face = { [key]: 1 };
        d.blinkTimer = 4;
        d._animate(1);
        if (binds.some(({ weights, i }) => !(weights[i] > .95))) throw Error("Inactive morph " + key);
      }
      d.resetMotion();
      d.setSpeaking(true);
      for(let k=0;k<25;k++){
        d.setMouthEnergy(.97,[.93,.022,.01,.023,.015],196);
        d._animate(1/60);
      }
      const correct=d.acting.bindings.filter(({weights,start})=>weights[start+3]>.14).length;
      d.setSpeaking(false);
      const fittings=[];
      d.vrm.scene.traverse(o=>{if(o.name?.startsWith("Atelier_"))fittings.push(o.name);});
      return { moved: moved.length, channels: d.channels.size, face, correct, fittings:fittings.length };
    });
    console.log(id, stats);
    assert.equal(stats.moved, 54);
    assert.equal(stats.correct,10,"Blender speech correctives on the face and mouth");
    if(id!=="lin")assert.ok(stats.fittings>0,"no head fittings");
    assert.equal(stats.channels, id === "lin" ? 54 : 55);
    assert.ok(stats.face.every(weight => weight > .95));

    await page.fill("#messageInput", "请用左手挥挥手");
    await page.click("#sendButton");
    await page.waitForFunction(() => app.vrm.motion?.gesture === "wave" && app.vrm.motion.side === "left");
    await page.waitForFunction(() => !app.turnActive);
    assert.equal(await page.evaluate(() => app.speaking || app.vrm.thinking), false);

    // Project the actual rig into canvas coordinates, then dispatch real pointer events.
    for (const [part, name, dy] of [
      ["face", "rightEye", -.025], ["head", "head", .135], ["torso", "upperChest", 0],
      ["arm", "leftLowerArm", 0], ["leg", "rightLowerLeg", 0],
    ]) {
      const { x, y } = await page.evaluate(({ name, dy }) => {
        const d = app.vrm;
        d.resetMotion();
        d.setFraming("full");
        d.camDist = d.camDistTarget;
        d.camLookY = d.camLookYTarget;
        d._updateCamera(0);
        d._animate(0);
        d.renderer.render(d.scene, d.camera);
        const node = d.bones.get(name).node;
        const p = node.getWorldPosition(node.position.clone());
        p.y += dy;
        p.project(d.camera);
        const rect = d.canvas.getBoundingClientRect();
        return { x: rect.left + (1 + p.x) * rect.width / 2, y: rect.top + (1 - p.y) * rect.height / 2 };
      }, { name, dy });
      await page.mouse.click(x, y);
      assert.equal(await page.evaluate(() => app.vrm.touch?.part), part, id + " " + part);
    }
    await page.evaluate(() => { app.vrm.touch.start -= 3; app.vrm._animate(.04); });
    await page.mouse.click(18, 460);
    await page.mouse.move(360, 430);
    await page.mouse.down();
    await page.mouse.move(465, 430);
    await page.mouse.up();
    assert.equal(await page.evaluate(() => app.vrm.touch), null);
    assert.notEqual(await page.evaluate(() => app.vrm.camYawTarget), 0);
    await page.mouse.dblclick(18, 460);
    assert.equal(await page.evaluate(() => app.vrm.camYawTarget), 0);
    await verifyTouch(page, id);
  }
  await page.click("#soundToggle");
  await page.evaluate(() => {
    app.turn = { gotMeta: true };
    inject({ type: "header", sample_rate: 24000 });
    inject({ type: "chunk", data: btoa("\0".repeat(24000)), energy: Array(13).fill(.8) });
    inject({ type: "end" });
  });
  await page.waitForFunction(() => app.vrm.mouthSmooth > .2, null, { timeout: 3000 });
  await page.waitForFunction(() => !app.speaking && !app.vrm.speaking && app.vrm.mouthSmooth < .01,
    null, { timeout: 4000 });
  assert.deepEqual(errors, []);
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader"] });
  try {
    await verify(await browser.newPage({ viewport: { width: 1360, height: 850 } }));
    console.log("VRM browser checks passed");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
