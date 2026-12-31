// Real rigs, simulated clock. All requests stay in Playwright.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");

async function exercise(persona) {
  const { applyPose } = await import("/js/vrm-pose.js");
  const { actionFor } = await import("/js/vrm-actions.js");
  const d = window.driver;
  await d.load("/vrm/" + persona + ".vrm", { persona });
  d.resetMotion();
  d.elapsed = 0;
  d.liveStarted = true;
  d.air = d.environment.air;
  d.setFraming("portrait");
  d.camLookY = d.camLookYTarget;
  d.camDist = d.camDistTarget;
  d._updateCamera(0);
  d.camera.updateMatrixWorld();
  const random = Math.random;
  let seed = 13579;
  Math.random = () => ((seed = Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const node = name => d.bones.get(name).node;
  const pos = name => node(name).getWorldPosition(node(name).position.clone());
  const limbs = ["left", "right"].map(s => ({
    s, wrist: pos(s + "Hand"), foot: pos(s + "Foot"),
    finger: node(s + "IndexProximal").quaternion.clone(),
    fingerPlay: 0, travel: 0,
  }));
  const idle = new Set(), dialog = new Set();
  let step = 0, swing = 0, bend = 0, clearance = 1;
  let staged = 0, frames = 0, gap = 1, twist = 0, tendon = 0;
  try {
    // Exercise the production pose layer directly to skip unrelated rendering,
    // spring chains and facial animation over 7,200 simulation steps.
    for (let i = 0; i < 60 * 120; i++) {
      d.elapsed = i / 60;
      d.listening = i >= 60 * 80 && i < 60 * 90;
      d.thinking = i >= 60 * 90 && i < 60 * 100;
      d.speaking = i >= 60 * 100;
      d.mouthSmooth = d.speaking ? .4 : 0;
      applyPose(d, 1 / 60, 0, 0, 0, 0);
      const life = d.life;
      if (life.amount > .97) {
        if (life.mode === "idle") idle.add(life.name);
        else dialog.add(life.mode);
      }
      let visible = false;
      for (const limb of limbs) {
        const { s } = limb;
        const wrist = pos(s + "Hand");
        const palm = pos(s + "MiddleProximal").project(d.camera);
        if (Math.abs(palm.x)<.96 && Math.abs(palm.y)<.96) visible=true;
        const orientation = node(s+"Hand").quaternion;
        if (limb.orientation) twist=Math.max(twist,limb.orientation.angleTo(orientation));
        else limb.orientation=orientation.clone();
        limb.orientation.copy(orientation);
        // A finger driven by one angle and fixed ratios would never break
        // this proportional relationship, even during a grasp or release.
        const phalanx = part=>node(s+"Index"+part).rotation.z;
        tendon=Math.max(tendon,Math.abs(phalanx("Intermediate")-1.28*phalanx("Proximal")));
        const distance = wrist.distanceTo(limb.wrist);
        step = Math.max(step, pos(s + "Foot").distanceTo(limb.foot));
        swing = Math.max(swing, distance);
        clearance = Math.min(clearance, pos(s + "MiddleDistal").distanceTo(pos(s + "Eye")));
        const direction = wrist.clone().sub(pos(s + "LowerArm"));
        bend = Math.max(bend, direction.angleTo(pos(s + "MiddleProximal").sub(wrist)));
        if (!life.name && life.mode === "idle") {
          limb.travel += distance;
          const q = node(s + "IndexProximal").quaternion;
          limb.fingerPlay = Math.max(limb.fingerPlay, q.angleTo(limb.finger));
        }
        limb.wrist.copy(wrist);
      }
      if(i>120){
        frames++;
        staged+=Number(visible);
        gap=Math.min(gap,limbs[0].wrist.distanceTo(limbs[1].wrist));
      }
    }
    d.resetMotion();
    for (let i = 0; i < 600 && !(d.life.mode === "idle" && d.life.amount > .94); i++) {
      d.elapsed += 1 / 60;
      d._animate(1 / 60);
    }
    if (d.life.amount < .94) throw Error("Idle did not resume");
    d.preview(actionFor(persona, "palm", 0));
    let interrupted = 0;
    for (let i = 0; i < 40; i++) {
      const p = pos(d.style.side + "Hand");
      d.elapsed += 1 / 60;
      d._animate(1 / 60);
      interrupted = Math.max(interrupted, p.distanceTo(pos(d.style.side + "Hand")));
    }
    if (d.life.name || !d.touch) throw Error("Click did not supersede idle");
    return { step, swing, bend, clearance, interrupted, handsInPortrait:staged/frames,
      gap, twist, tendon, idle: [...idle], dialog: [...dialog],
      free: limbs.map(({ travel, fingerPlay }) => ({ travel, fingerPlay })) };
  } finally {
    Math.random = random;
  }
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader"] });
  try {
    const page = await browser.newPage();
    const base = path.join(__dirname, "../frontend");
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body:
        '<script type="importmap">{"imports":{"three":"/vendor/three.module.min.js"}}</script>' +
        '<div style="height:640px;width:450px"><canvas></canvas></div>' });
      if (!/^\/(js|vendor|vrm)\/[a-zA-Z0-9._-]+$/.test(url.pathname)) return route.abort();
      return route.fulfill({ path: path.join(base, url.pathname) });
    });
    await page.goto("http://127.0.0.1:18765/");
    await page.evaluate(async () => {
      const { VRMDriver } = await import("/js/vrm-driver.js");
      window.driver = new VRMDriver(document.querySelector("canvas"));
      cancelAnimationFrame(driver.rafId);
    });
    for (const id of ["cheng", "nuan", "lin"]) {
      const report = await page.evaluate(exercise, id);
      console.log(id, report);
      assert.ok(report.idle.length >= 4 && report.dialog.length === 3);
      assert.ok(report.step < .008 && report.clearance > .055);
      assert.ok(report.swing < .04 && report.bend < 1.03 && report.interrupted < .06);
      assert.ok(report.handsInPortrait>.82 && report.twist<.19 && report.tendon>.05);
      assert.ok(report.gap>.06, id+" wrists crossed");
      for (const arm of report.free) assert.ok(arm.travel > .4 && arm.fingerPlay > .12);
    }
  } finally {
    await browser.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
