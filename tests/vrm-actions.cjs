// Load the production VRM modules and all three rigs without a backend,
// account or conversation. Run with Node + Playwright and local Chrome.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");

async function exercise(page, id) {
  return page.evaluate(async persona => {
    const { actionFor, actionsFor } = await import("/js/vrm-actions.js");
    const { REGIONS } = await import("/js/vrm-pick.js");
    const d = window.driver;
    await d.load("/vrm/" + persona + ".vrm", { persona });
    const actions = actionsFor(persona);
    const pos = name => {
      const node = d.bones.get(name).node;
      return node.getWorldPosition(node.position.clone());
    };
    const reset = () => {
      d.resetMotion();
      d.setEmotion("warm", .55);
      d.elapsed = 0;
      d.blinkTimer = 6;
      d.faceWeights = {};
      d._animate(0);
    };
    const advance = () => {
      d.elapsed += 1 / 30;
      d._animate(1 / 30);
    };
    const seen = new Set(), arms = new Set(), poses = new Set();
    const minimum = { hand: 1, finger: 1 };
    let stepMax = 0, stepName, wristMax = 0, wristName;
    if (actionFor(persona, "unknown") !== null || actionFor(persona, "crown", 3) !== null) {
      throw Error("Unrecognized variants must fall back to the zone reaction");
    }
    for (const region of REGIONS) {
      for (let variation = 0; variation < 3; variation++) {
        const action = actionFor(persona, region, variation);
        if (!action || action.persona !== persona || action.variation !== variation ||
            action.region !== region || !actions.includes(action)) throw Error(persona + " missing " + region);
        seen.add(action.id);
        reset();
        const part = d.preview(action);
        if (d.touch.action !== action || !part) throw Error("Failed preview " + action.id);
        const side = d.touch.side;
        const other = side === "left" ? "right" : "left";
        let current = pos(side + "Hand");
        const stance = pos(other + "Foot");
        const armTrack = [], poseTrack = [];
        const frames = Math.ceil(action.duration * 30);
        for (let frame = 1; frame <= frames; frame++) {
          advance();
          const after = pos(side + "Hand");
          const jump = current.distanceTo(after);
          if (jump > wristMax) { wristMax = jump; wristName = action.id; }
          current = after;
          const eye = pos(side + "Eye");
          const hand = eye.distanceTo(after), finger = eye.distanceTo(pos(side + "MiddleDistal"));
          if (hand < minimum.hand) Object.assign(minimum, { hand, handId: action.id });
          if (finger < minimum.finger) Object.assign(minimum, { finger, fingerId: action.id });
          if (part === "leg") {
            const drift = pos(other + "Foot").distanceTo(stance);
            if (drift > stepMax) { stepMax = drift; stepName = action.id; }
          }
          if (![.29, .46, .66].some(k => frame === Math.round(frames * k))) continue;
          for (const { node } of d.bones.values()) {
            const q = node.quaternion;
            if (!Number.isFinite(q.length()) || Math.abs(1 - q.length()) > .001) {
              throw Error("Invalid bone rotation: " + action.id);
            }
            poseTrack.push(...q.toArray().map(v => Math.round(v * 100)));
          }
          // Ignore durations, names, sides, and faces. Sample each arm in
          // its own shoulder frame at 1cm / .05 quaternion precision.
          for (const arm of [d.arms.left, d.arms.right]) {
            armTrack.push(...arm.wrist.toArray().map(v => Math.round(v * 100)),
              ...arm.palm.toArray().map(v => Math.round(v * 20)));
          }
        }
        arms.add(armTrack.join());
        poses.add(poseTrack.join());
        if (d.touch) advance();
        if (d.touch) throw Error("Unfinished reaction " + action.id);
      }
    }
    // A fast interruption should settle and release both arms. Speech must
    // still reserve mouth blend space independently of the eye reaction.
    reset();
    d.setSpeaking(true);
    d.setMouthEnergy(.81);
    d.preview(actionFor(persona, "eye", 0));
    for (let i = 0; i < 14; i++) advance();
    const mouth = d.mouthSmooth;
    const lids = d.faceWeights.EYE_CLOSE_R + d.faceWeights.EYE_CLOSE_L;
    for (const part of ["toe", "crown", "fingers", "chin", "knee", "palm"]) {
      d.preview(actionFor(persona, part, 1));
      for (let i = 0; i < 9; i++) advance();
    }
    d.setSpeaking(false);
    // Check recovery before the first spontaneous idle (Nuan at t=5s).
    for (let i = 0; i < 80; i++) advance();
    if (d.touch || d.step.lift || d.arms.left.amount || d.arms.right.amount) throw Error("Pose stuck");
    const idle = { cheng: [8, "hip"], nuan: [7, "guard"], lin: [10, "collar"] }[persona];
    while (d.elapsed < idle[0]) advance();
    if (d.arms.right.pose !== idle[1]) throw Error("Missing idle for " + persona);
    while (d.elapsed < 13) advance();
    if (d.arms.left.amount || d.arms.right.amount) throw Error("Idle did not release");
    // Interrupt a backwards heel lift with a face tap. A discontinuous
    // substitution of the default step used to jump the ankle by 7 cm.
    reset();
    d.preview(actionFor(persona, "thigh", 1));
    const foot = d.touch.side + "Foot";
    for (let i = 0; i < 30; i++) advance();
    d.preview(actionFor(persona, "eye", 2));
    let last = pos(foot);
    for (let i = 0; i < 24; i++) {
      d.elapsed += 1 / 60;
      d._animate(1 / 60);
      const current = pos(foot);
      if (last.distanceTo(current) > .04) throw Error("Step interrupted with an ankle jump");
      last = current;
    }
    const scores = new Set(actions.map(a => [a.startPose, a.endPose, a.support].join())).size;
    return { count: actions.length, ids: seen.size, names: new Set(actions.map(a => a.name)).size,
      regions: REGIONS.length, scores, arms: arms.size, poses: poses.size, mouth, lids,
      wristMax, wristName, stepMax, stepName, minimum };
  }, id);
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader"] });
  try {
    const page = await browser.newPage();
    const base = path.join(__dirname, "../frontend");
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.route("http://localhost/**", route => {
      const url = new URL(route.request().url());
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body:
        '<script type="importmap">{"imports":{"three":"/vendor/three.module.min.js"}}</script>' +
        '<div style="height:640px;width:450px"><canvas></canvas></div>' });
      if (!/^\/(js|vendor|vrm)\/[a-zA-Z0-9._-]+$/.test(url.pathname)) return route.abort();
      return route.fulfill({ path: path.join(base, url.pathname) });
    });
    await page.goto("http://localhost/");
    await page.evaluate(async () => {
      const { VRMDriver } = await import("/js/vrm-driver.js");
      window.driver = new VRMDriver(document.querySelector("canvas"));
      cancelAnimationFrame(driver.rafId);
    });
    for (const id of ["cheng", "nuan", "lin"]) {
      const result = await exercise(page, id);
      console.log(id, result);
      assert.ok(result.regions >= 36);
      assert.equal(result.count, result.regions * 3);
      for (const field of ["ids", "names", "scores", "poses", "arms"]) assert.equal(result[field], result.count, field);
      assert.ok(result.mouth > .78 && result.lids > .35);
      assert.ok(result.wristMax < .09 && result.stepMax < .008, "arm continuity and foot contact");
      assert.ok(result.minimum.hand > .11 && result.minimum.finger > .05, "hand clearance near eye");
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
