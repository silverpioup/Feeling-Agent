// Standalone smoke and audio regression tests. Run with node tests/ambience-browser.cjs.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function run() {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const source = fs.readFileSync(path.join(__dirname, '../frontend/js/ambience.js'), 'utf8');
    await page.evaluate(async code => {
      const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      window.Engine = (await import(url)).AmbienceEngine;
      URL.revokeObjectURL(url);
    }, source);

    // Render actual stereo samples with a reproducible sequence of events.
    const results = await page.evaluate(async () => {
      const Native = window.AudioContext;
      const random = Math.random;
      const results = {};
      try {
        for (const id of ['lamp', 'rain', 'sunset', 'morning']) {
          let seed = 360;
          Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32;
          const hz = 48000;
          const ctx = new OfflineAudioContext(2, 24 * hz, hz);
          window.AudioContext = function () { return ctx; };
          // Offline contexts start suspended until startRendering().
          ctx.resume = () => {};
          const engine = new Engine();
          engine.setScene(id);
          engine.toggle(true);
          clearInterval(engine.current.timer);
          engine.current.schedule(24);
          const mix = await ctx.startRendering();
          const l = mix.getChannelData(0), r = mix.getChannelData(1);
          let peak = 0, energy = 0, diff = 0, delta = 0;
          for (let i = 1; i < l.length; i++) {
            peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
            energy += .5 * (l[i] ** 2 + r[i] ** 2);
            diff += (l[i] - r[i]) ** 2;
            delta = Math.max(delta, Math.abs(l[i] - l[i - 1]), Math.abs(r[i] - r[i - 1]));
          }
          const db = n => +(20 * Math.log10(n)).toFixed(2);
          results[id] = { peak: db(peak), rms: db(Math.sqrt(energy / l.length)),
            stereo: +(diff / energy).toFixed(3), delta: +delta.toFixed(4) };
        }
      } finally {
        window.AudioContext = Native;
        Math.random = random;
      }
      return results;
    });
    console.table(results);
    for (const [id, audio] of Object.entries(results)) {
      assert(audio.peak < -8, id + ' peak is too high');
      assert(audio.rms > -49 && audio.rms < -30, id + ' level out of range');
      assert(audio.stereo > .05, id + ' lost stereo width');
      assert(audio.delta < .15, id + ' abrupt discontinuity');
    }

    // Live context covers the browser's asynchronous onended / suspend paths.
    const engine = await page.evaluate(async () => {
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      const e = new Engine();
      e.setScene('rain');
      e.setVolume(.5);
      e.setDucking(false);
      const lazy = !e.ctx && !e.enabled;
      e.toggle(true);
      await wait(120);
      e.setDucking(true);
      await wait(540);
      const duck = e.master.gain.value;
      e.setDucking(false);
      const outgoing = [e.current];
      for (const id of ['lamp', 'morning', 'sunset']) {
        e.setScene(id);
        outgoing.push(e.current);
        await wait(65);
      }
      e.toggle(false);
      e.toggle(true);
      await wait(1400);
      const gain = e.master.gain.value;
      const running = e.enabled && e.ctx.state === 'running' && e.current.sources.size > 0;
      outgoing.push(e.current);
      e.toggle(false);
      for (let i = 0; i < 30 && e.ctx.state !== 'suspended'; i++) await wait(100);
      const stopped = !e.enabled && e.ctx.state === 'suspended' && !e.retiring &&
        outgoing.every(scene => !scene.sources.size && !scene.events.length);
      e.toggle(true);
      await wait(170);
      const resumed = e.ctx.state === 'running';
      const ctx = e.ctx;
      await e.dispose();
      return { lazy, duck, gain, running, stopped, resumed, closed: ctx.state === 'closed' };
    });
    console.log(engine);
    assert(Math.abs(engine.duck - .14) < .001);
    assert(engine.gain > .48 && engine.gain <= .5);
    assert(engine.lazy && engine.running && engine.stopped && engine.resumed && engine.closed);
    // Serve the production MP3 files locally. Test loading independently of
    // chat, the user's microphone and the backend configuration.
    const requests = [];
    await page.route('http://room.test/**', route => {
      const pathName = new URL(route.request().url()).pathname;
      if (pathName === '/') return route.fulfill({ contentType:'text/html', body:'<!doctype html>' });
      if (!/^\/assets\/ambience\/(lamp|morning|rain|sunset)\.mp3$/.test(pathName)) return route.abort();
      requests.push(pathName);
      return route.fulfill({ contentType:'audio/mpeg', path:path.join(__dirname, '../frontend', pathName) });
    });
    await page.goto('http://room.test/');
    await page.evaluate(async code => {
      const url = URL.createObjectURL(new Blob([code], { type:'text/javascript' }));
      window.Engine = (await import(url)).AmbienceEngine;
      URL.revokeObjectURL(url);
      window.room = new Engine();
      room.setScene('rain');
    }, source);
    assert.equal(requests.length,0);
    const wet = {};
    for (const place of ['lamp','rain','sunset','morning']) {
      wet[place] = await page.evaluate(async place => {
        const Native = window.AudioContext;
        const hz = 48000;
        const ctx = new OfflineAudioContext(2, 54 * hz, hz);
        ctx.resume = () => {};
        window.AudioContext = function () { return ctx; };
        const e = new Engine();
        e.setScene(place);
        e.toggle(true);
        clearInterval(e.current.timer);
        window.AudioContext = Native;
        if (!await e.current.ready) throw Error('Missing stereo bed for ' + place);
        const {buffer,loopStart,loopEnd} = e.current.bedSource;
        const raw = buffer.getChannelData(0);
        const seam = Math.abs(raw[Math.round(loopStart*hz)] - raw[Math.round(loopEnd*hz)-1]);
        e.current.schedule(54);
        const mix = await ctx.startRendering();
        const l=mix.getChannelData(0),r=mix.getChannelData(1);
        let peak=0, energy=0, width=0, delta=0;
        for (let i=1;i<l.length;i++) {
          peak=Math.max(peak,Math.abs(l[i]),Math.abs(r[i]));
          energy+=.5*(l[i]**2+r[i]**2);
          width+=(l[i]-r[i])**2;
          delta=Math.max(delta, Math.abs(l[i]-l[i-1]), Math.abs(r[i]-r[i-1]));
        }
        const db=v=>+(20*Math.log10(v)).toFixed(2);
        return { seconds:+buffer.duration.toFixed(2), period:+(loopEnd-loopStart).toFixed(3),
          seam:+seam.toFixed(4), peak:db(peak), rms:db(Math.sqrt(energy/l.length)),
          stereo:+(width/energy).toFixed(3), delta:+delta.toFixed(4) };
      },place);
      const clip = wet[place];
      assert(clip.period>40 && clip.seconds>clip.period,place+' too short');
      assert(clip.peak < -8 && clip.rms > -43 && clip.rms < -30,place+' levels');
      assert(clip.stereo > .12 && clip.delta < .15 && clip.seam < .15,place+' stereo / join');
    }
    console.table(wet);
    const switches = await page.evaluate(async ()=>{
      const wait = t=>new Promise(resolve=>setTimeout(resolve,t));
      room.toggle(true);
      const first = room.current;
      room.setScene('lamp');
      const second = room.current;
      room.setScene('morning');
      const active = room.current;
      const loaded = await Promise.all([first.ready, second.ready, active.ready]);
      room.setView(.7);
      await wait(1200);
      const separated = active.ears[0].delayTime.value > active.ears[1].delayTime.value;
      const retired = first.abort.signal.aborted && second.abort.signal.aborted &&
        !first.sources.size && !second.sources.size && !room.retiring;
      room.toggle(false);
      await wait(1100);
      const muted = !active.sources.size && room.ctx.state==='suspended';
      await room.dispose();
      return {loaded,separated,retired,muted};
    });
    assert.deepEqual(switches,{loaded:[false,false,true],separated:true,retired:true,muted:true});
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
