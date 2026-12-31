// Run only on the local demo server with a disposable DB. This creates a journal entry.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

async function testRoom(page) {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/app.js", async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: await response.text() + "\nwindow.room = state;" });
  });
  await page.goto("http://127.0.0.1:18765/");
  await page.waitForFunction(() => window.room?.socket?.ws?.readyState === 1);
  assert.equal(await page.evaluate(() => room.config.demo_mode), true);
  await page.click("#soundToggle");
  await page.click("#ambienceBtn");
  await page.click("#placeBtn");
  await page.click(".scene-btn[data-scene=morning]");
  const visit = async (id, scene) => {
    await page.locator(".companion-tab").nth(["cheng","lin","nuan"].indexOf(id)).click();
    await page.waitForFunction(name => room.vrm.persona === name &&
      document.querySelector("#stageLoader").classList.contains("hidden"), id);
    assert.deepEqual(await page.evaluate(() => [room.ambience.scene, room.ambience.enabled,
      document.body.dataset.scene, document.querySelector(".cat").src.split("/").pop()]),
      [scene, true, scene, "cat-" + scene + ".webp"]);
  };
  for (const [person, scene] of [["lin", "rain"], ["nuan", "sunset"], ["cheng", "morning"]]) {
    await visit(person, scene);
    await page.click("#actionBtn");
    const hand = page.locator('#handInvites [data-pair="hold"]');
    await hand.click();
    await page.waitForFunction(()=>room.vrm.contact?.amount>.98);
    assert.equal(await hand.getAttribute("aria-pressed"), "true");
    await page.keyboard.down("Space");
    await page.waitForFunction(()=>room.vrm.contact?.grip>.83);
    assert.match(await page.textContent("#actionIntro"), /松开/);
    await page.keyboard.up("Space");
    await page.waitForFunction(()=>!room.vrm.contact,null,{timeout:3900});
    assert.equal(await hand.getAttribute("aria-pressed"), "false");
    const ids = [];
    for (const tab of await page.locator("#actionFilter button").all()) {
      await tab.click();
      const choices = page.locator("#actionList button");
      ids.push(...await choices.evaluateAll(buttons => buttons.map(b => b.dataset.action)));
      await choices.first().click();
      assert.equal(await page.evaluate(() => room.vrm.touch.action.id),
        await choices.first().getAttribute("data-action"));
    }
    assert.equal(new Set(ids).size, 120);
    assert.equal(await page.evaluate(() => room.vrm.framing), "full");
    await page.keyboard.press("Escape");
  }
  await page.click("#ambienceBtn");
  await page.click("#expandBtn");
  await page.waitForFunction(() => document.querySelector("#vrmCanvas").clientWidth === innerWidth);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  const note = "今天看到了海，很开心";
  await page.fill("#messageInput", note + "，帮我记下今天的心情。");
  await page.click("#sendButton");
  await page.waitForSelector(".agent-strip");
  await page.click("#tabNotebook");
  await page.locator("#moodChart g").last().tap();
  assert.ok((await page.textContent(".mood-legend")).includes("海"));
  assert.ok((await page.textContent("#journalList")).includes(note));
  await page.click("#tabChat");
  await page.click("#ritualBreath");
  await page.click(".breath-toggle");
  await page.waitForFunction(() => room.vrm.breathSync?.phase === "inhale");
  await page.click(".breath-toggle");
  assert.equal(await page.evaluate(() => room.vrm.breathSync), null);
  for (const [width, height] of [[360,640],[390,844],[740,360],[1024,768],[1440,900]]) {
    await page.setViewportSize({width,height});
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("button,textarea")]
      .filter(node => node.offsetHeight && !node.closest("[inert]") &&
        (node.getBoundingClientRect().right > innerWidth + 1 ||
          // The portrait selection ring deliberately sits outside the photo.
          (!node.matches(".companion-tab") && node.scrollWidth > node.clientWidth + 1)))
      .map(node => node.id || node.className)), [], width + "px");
  }
  assert.deepEqual(errors, []);
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader"] });
  try {
    await testRoom(await browser.newPage({ viewport: { width: 1440, height: 900 }, hasTouch: true }));
    console.log("Room, action book, scenes and touch notebook passed");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
