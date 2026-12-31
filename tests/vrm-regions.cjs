// Run against a local Feeling Agent instance, as for vrm-browser.cjs.
// Exercise the production pointer handler with real integer CSS pixel clicks.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

async function setup(page) {
  // Keep the app's import map and VRM loader but skip chat, audio and auto-idles.
  await page.route("**/app.js", route => route.fulfill({ contentType: "text/javascript", body: "" }));
  await page.goto("http://127.0.0.1:18765/");
  return page.evaluate(async () => {
    const { VRMDriver } = await import("/js/vrm-driver.js");
    const { REGIONS, REGION_NAMES, REGION_GROUPS } = await import("/js/vrm-pick.js");
    const stage = document.createElement("div");
    const canvas = document.createElement("canvas");
    stage.style.cssText = "position:fixed;inset:0";
    canvas.style.cssText = "display:block;width:100%;height:100%";
    stage.append(canvas);
    document.body.replaceChildren(stage);
    const d = window.driver = new VRMDriver(canvas);
    window.reactions = [];
    canvas.addEventListener("reaction", event => window.reactions.push(event.detail));
    // The pose must stay fixed between measuring and clicking each tiny target.
    cancelAnimationFrame(d.rafId);
    return { REGIONS, REGION_NAMES, REGION_GROUPS };
  });
}

async function measure(id) {
  const d = window.driver;
  d.resetMotion();
  d.elapsed = 0;
  d.pointerNdc.x = d.pointerNdc.y = 0;
  await d.load("/vrm/" + id + ".vrm", { persona: id });
  d.setFraming("full");
  d.camDist = d.camDistTarget;
  d.camLookY = d.camLookYTarget;
  d.blinkTimer = 5;
  d._updateCamera(0);
  d.camera.updateMatrixWorld();
  d._animate(0);
  d.vrm.scene.updateMatrixWorld(true);
  d.renderer.render(d.scene, d.camera);
  const pos = name => {
    const bone = d.bones.get(name).node;
    return bone.getWorldPosition(bone.position.clone());
  };
  // Distances in metres, relative to the posed joints, never to the screen.
  const at = (name, dx = 0, dy = 0) => {
    const p = pos(name);
    p.x += dx;
    p.y += dy;
    return p;
  };
  const head = d.bones.get("head").node;
  const eye = head.worldToLocal(pos("leftEye"));
  const face = (x, y, depth = .09) =>
    head.localToWorld(eye.clone().set(x * d.facing, eye.y + y, depth * d.facing));
  const upper = t => at("leftUpperArm", .024).lerp(at("leftLowerArm", .024), t);
  const lower = t => pos("leftLowerArm").lerp(pos("leftHand"), t);
  const shin = t => pos("leftLowerLeg").lerp(pos("leftFoot"), t);
  const hairTip = {
    cheng: face(.07, -.092, .08),
    lin: face(.08, -.045, .08),
    nuan: pos("leftEye").set(.262, pos("leftEye").y - .48, 0),
  };
  const targets = {
    crown: face(.029, .08), fringe: face(.02, .037), temple: face(.072, .03),
    sideHair: face(.078, -.015), hairTip: hairTip[id],
    brow: face(.036, .011), eye: face(.035, 0), eyeCorner: face(.05, -.01),
    cheek: face(.035, -.045), cheekbone: face(.033, -.028),
    lips: face(.007, -.059), chin: face(.005, -.083),
    bridge: face(.003, -.016), nose: face(.003, -.035),
    shoulder: upper(.09), upperArm: upper(.34), lowerArm: upper(.66),
    elbow: pos("leftLowerArm"), forearm: lower(.37), cuff: lower(.66),
    wrist: lower(.9), palm: at("leftHand", 0, -.03), thumb: pos("leftThumbDistal"),
    fingers: pos("leftMiddleIntermediate"), fingertips: pos("leftMiddleDistal"),
    collar: pos("neck"), collarbone: at("upperChest", 0, .06),
    chest: pos("upperChest"), ribs: pos("chest"),
    waist: pos("spine"), flank: at("spine", .078), hem: pos("hips"),
    thigh: pos("leftUpperLeg").lerp(pos("leftLowerLeg"), .5),
    knee: pos("leftLowerLeg"), shin: shin(.31), calf: shin(.65),
    ankle: pos("leftFoot"), instep: at("leftFoot", 0, -.036),
    toe: at("leftFoot", 0, -.085), sole: at("leftFoot", 0, -pos("leftFoot").y - .009),
  };
  const box = d.canvas.getBoundingClientRect();
  return Object.entries(targets).map(([region, p]) => {
    p.project(d.camera);
    return { region, x: Math.round(box.left + (1 + p.x) * box.width / 2),
      y: Math.round(box.top + (1 - p.y) * box.height / 2) };
  });
}

// Move a hand across the body and rotate the camera. Wrist and finger hits must
// still belong to the raised arm, even over a sleeve or in front of the face.
function wave(side) {
  const d = window.driver;
  d.elapsed = 0;
  d.pointerNdc.x = d.pointerNdc.y = 0;
  d.camYaw = d.camYawTarget = side === "left" ? -.52 : .52;
  d._updateCamera(0);
  d.camera.updateMatrixWorld();
  d.perform({ gesture: "wave", side });
  for (let i = 0; i < 45; i++) {
    d.elapsed += 1 / 60;
    d._animate(1 / 60);
  }
  d.vrm.scene.updateMatrixWorld(true);
  return ["Hand", "ThumbDistal", "MiddleIntermediate", "MiddleDistal"].map(name => {
    const bone = d.bones.get(side + name).node;
    const p = bone.getWorldPosition(bone.position.clone()).project(d.camera);
    d.pointerNdc.x = p.x;
    d.pointerNdc.y = p.y;
    const h = d._pick();
    return [h?.side, h?.region];
  });
}

async function verify(page) {
  const { REGIONS, REGION_NAMES, REGION_GROUPS } = await setup(page);
  assert.ok(new Set(REGIONS).size >= 40);
  assert.deepEqual(Object.values(REGION_GROUPS).flat().sort(), REGIONS.slice().sort());
  assert.equal(new Set(Object.values(REGION_NAMES)).size, REGIONS.length);
  for (const id of ["cheng", "lin", "nuan"]) {
    const targets = await page.evaluate(measure, id);
    assert.deepEqual(targets.map(t => t.region).sort(), REGIONS.slice().sort());
    const failures = [];
    const actions = new Set();
    for (const { region, x, y } of targets) {
      await page.mouse.click(x, y, { clickCount: 3 });
      const result = await page.evaluate(() => {
        const d = window.driver;
        const t = d.touch;
        d.resetMotion();
        return { region: t?.region, zone: t?.zone, repeat: t?.repeat, events: window.reactions.splice(0) };
      });
      if (result.region !== region || !REGION_GROUPS[result.zone]?.includes(region)
          || result.repeat !== 2 || result.events.length !== 3
          || result.events.some((a, i) => a.region !== region || a.persona !== id || a.variation !== i)) {
        failures.push({ id, region, x, y, result });
      }
      for (const action of result.events) actions.add(action.id);
    }
    assert.deepEqual(failures, []);
    assert.equal(actions.size, REGIONS.length * 3);
    for (const side of ["left", "right"]) {
      const hits = await page.evaluate(wave, side);
      assert.deepEqual(hits, ["palm", "thumb", "fingers", "fingertips"].map(r => [side, r]), id);
    }
    console.log(id, targets.length, "regions clicked,", actions.size, "actions triggered");
  }
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader"] });
  try {
    await verify(await browser.newPage({ viewport: { width: 920, height: 880 } }));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
