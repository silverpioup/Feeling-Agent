// Real materials, gestures and depth passes, in the disposable demo service.
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const path=require("node:path"), fs=require("node:fs");
const root="http://127.0.0.1:18765";
const print=process.argv.includes("--print");
const proof=process.argv.includes("--proof") ? process.argv[process.argv.indexOf("--proof")+1] : null;
const cases=[["cheng",0,"lamp","release","portrait"],["lin",1,"rain","sing","portrait"],
  ["nuan",2,"sunset","both","half"],["cheng",0,"morning","dance","full"]];
async function exercise(p){
  const errors=[];
  p.on("pageerror",e=>errors.push(e.message));
  p.on("console",m=>{if(m.type()==="error")errors.push(m.text())});
  await p.route("**/app.js",async r=>{
    const response=await r.fetch();
    return r.fulfill({response,body:await response.text()+"\nwindow.lab=state"});
  });
  await p.addInitScript(()=>{
    localStorage.setItem("feeling-voice","0");
    localStorage.setItem("feeling-resolution","native");
    localStorage.setItem("feeling-motion","natural");
  });
  await p.goto(root);
  const wait=(fn,arg=null)=>p.waitForFunction(fn,arg,{timeout:20000});
  const snap=async label=>{
    if(!proof)return;
    await p.screenshot({path:path.join(proof,label+".png")});
  };
  await wait(()=>window.lab?.vrm?.vrm&&!lab.vrm.motion&&lab.vrm.environment.active);
  await p.evaluate(async()=>{
    window.d=lab.vrm;
    window.create=(await import("/js/unwind.js")).createUnwind;
    window.seeds=()=>{
      const g=mesh().geometry;
      let n=0;
      for(let i=0;i<g.instanceCount;i++)n+=g.getAttribute("shape").getW(i)!==2;
      return n;
    };
    window.mesh=()=>d.scene.children.find(m=>m.name.startsWith("Unwind"));
    window.fixed=(beat,steps=1,mode=window.mode)=>{
      for(let n=0;n<steps;n++){
        const dt=1/60;
        const frame={mode,beat:beat+n*dt,beats:40,bpm:60,level:1,energy:.43,persona:d.persona};
        d.elapsed+=dt;
        if(window.fx)d.setDance(frame);
        d._animate(dt);d._updateCamera(dt);
        d.vrm.scene.updateMatrixWorld(true);d.camera.updateMatrixWorld();
        window.fx?.update(frame,dt);
      }
      const w=d.environment;
      w.advance(0);d._updateShadows();
      d.updatePortrait?.(d.atmosphere,w.visualTime,d.camYaw,w.weather,d.air,d.faceWeights);
      w.render(d.camera,d.scene,0,d.camDist);
    };
    window.aim=(x,y)=>{
      const r=d.canvas.getBoundingClientRect();
      return [r.x+r.width*x,r.y+r.height*y];
    };
  });
  for(const [actor,i,place,mode,framing] of cases){
    await p.evaluate(([index,place])=>{
      document.querySelectorAll(".companion-tab")[index].click();
      document.querySelector('.scene-btn[data-scene="'+place+'"]').click();
    },[i,place]);
    await wait(([actor,place])=>d.persona===actor && d.environment.active?.place===place &&
      !d.environment.previous && !d.motion && document.querySelector("#stageLoader.hidden"),[actor,place]);
    const before=await p.evaluate(([mode,framing])=>{
      cancelAnimationFrame(d.rafId);
      window.mode=mode;
      d.resetMotion();d.setFraming(framing);
      d.camDist=d.camDistTarget;d.camLookY=d.camLookYTarget;
      fixed(0,103);fixed(0,1);
      return d.scene.children.length;
    },[mode,framing]);
    const info=await p.evaluate(()=>{
      window.fx=create(d);
      fixed(0,180);
      const v=mesh();
      const vertices=v.geometry.getAttribute("bead").array;
      let min=100,max=-100;
      for(let i=0;i<v.geometry.instanceCount;i++){
        min=Math.min(min,vertices[4*i+2]);max=Math.max(max,vertices[4*i+2]);
      }
      const t=performance.now();
      for(let n=0;n<320;n++)fx.update({mode,beat:3+n/320,level:1,energy:.4,beats:40,bpm:60},1/320);
      const cpu=(performance.now()-t)/320;
      fixed(4);
      return {n:seeds(),depth:max-min,cpu,error:d.renderer.getContext().getError()};
    });
    assert.deepEqual(errors,[]);
    assert.ok(info.n>80&&info.n<=200&&info.depth>.53,JSON.stringify(info));
    assert.equal(info.error,0);
    await snap(actor+"-"+place);
    if(mode==="both"){
      const ribbons=await p.evaluate(()=>{
        d.perform({gesture:"wave",duration:2});
        fixed(4.01,27);
        return mesh().geometry.instanceCount-seeds();
      });
      assert.ok(ribbons>2,"finger trail");
      await snap("wave");
    }
    if(mode==="dance"){
      const first=await p.evaluate(()=>{
        fixed(4.01,83);
        const g=mesh().geometry, items=[];
        for(let k=0;k<g.instanceCount;k++)if(g.getAttribute("shape").getW(k)===3)
          items.push([g.getAttribute("bead").getY(k),g.getAttribute("bead").getW(k)]);
        return items;
      });
      assert.ok(first.length>=1 && Math.abs(first[0][0]-.004)<.0001);
      await snap("landing");
      const radius=await p.evaluate(()=>{
        fixed(5.41,21);
        const g=mesh().geometry;
        for(let k=0;k<g.instanceCount;k++)if(g.getAttribute("shape").getW(k)===3)return g.getAttribute("bead").getW(k);
      });
      assert.ok(radius>first[0][1]);
    }
    if(mode==="release"){
      const start=await p.evaluate(()=>{
        const env=d.environment;
        for(const x of [.18,.83,.24,.75]){
          for(const y of [.39,.46,.29,.61]){
            const [px,py]=aim(x,y);
            d.pointerNdc={x:2*x-1,y:1-2*y};
            if(document.elementFromPoint(px,py)===d.canvas&&!d._pick() &&
               !env.active.controller.locate?.(d.camera,d.pointerNdc,env.visualTime,false))return [px,py];
          }
        }
        throw Error("no empty point");
      });
      await p.mouse.move(...start);await p.mouse.down();
      const held=await p.evaluate(()=>{fixed(4,96);return seeds()});
      assert.ok(held>=info.n+36,"hold failed");
      await snap("held");
      const source=await p.evaluate(()=>{
        const g=mesh().geometry;
        for(let k=0;k<g.instanceCount;k++){
          if(g.getAttribute("shape").getW(k)!==4)continue;
          const t=d.camera.position.clone().fromBufferAttribute(g.getAttribute("bead"),k);
          t.project(d.camera);
          return aim(.5+.5*t.x,.5-.5*t.y);
        }
        return [];
      });
      assert.ok(Math.hypot(source[0]-start[0],source[1]-start[1])<18,"pointer projected into wrong plane");
      if(print){
        const dimensions=await p.evaluate(async()=>{
          const bitmap=await createImageBitmap(await d.captureUHD());
          const size=[bitmap.width,bitmap.height];bitmap.close();return size;
        });
        assert.deepEqual(dimensions,[3840,2160]);
      }
      await p.mouse.up();
      const released=await p.evaluate(()=>{fixed(5.6,38);return seeds()});
      assert.ok(released>info.n,"release vanished");
      await snap("released");
      const idle=await p.evaluate(()=>{fixed(6.3,130);return seeds()});
      assert.ok(Math.abs(idle-info.n)<5);
      await p.mouse.move(...start);await p.mouse.down();
      await p.mouse.move(start[0]+50,start[1]-14,{steps:4});
      const drag=await p.evaluate(()=>{fixed(8.6,47);return [seeds(),d.camYawTarget]});
      await p.mouse.up();
      assert.ok(drag[0]<=info.n+5&&Math.abs(drag[1])>.13,"drag not released");
      const eye=await p.evaluate(()=>{
        const q=d.bones.get("leftEye").node.getWorldPosition(d.camera.position.clone()).project(d.camera);
        return aim(.5+.5*q.x,.5-.5*q.y);
      });
      await p.mouse.move(...eye);await p.mouse.down();
      const count=await p.evaluate(()=>{fixed(9.4,40);return seeds()});
      await p.mouse.up();
      assert.ok(count<info.n+6);
      assert.ok(await p.evaluate(()=>!!d.touch));
      await p.emulateMedia({reducedMotion:"reduce"});
      assert.equal(await p.evaluate(()=>{fixed(10);return mesh().visible}),false);
      await p.emulateMedia({reducedMotion:"no-preference"});
    }
    const result=await p.evaluate(()=>{
      d.environment.motion="gentle";fixed(12,65);
      const gentle=mesh().geometry.instanceCount;
      d.environment.motion="still";fixed(14);
      const still=mesh().visible;
      d.environment.motion="natural";fixed(40);
      const over=mesh().visible;
      const warmMemory={...d.renderer.info.memory};
      fx.dispose();fx.dispose();window.fx=null;d.setDance(null);
      const coldMemory={...d.renderer.info.memory};
      fixed(0);
      const out={warmMemory,coldMemory,gentle,still,over,removed:!mesh(),objects:d.scene.children.length,
        error:d.renderer.getContext().getError()};
      d.resetMotion();d._startLoop();
      return out;
    });
    console.log(actor,place,info.n,info.depth.toFixed(2),"m",info.cpu.toFixed(3),"ms",result.gentle,result.coldMemory.geometries-result.warmMemory.geometries);
    assert.ok(result.gentle<info.n*.6 && !result.still && !result.over && result.removed);
    assert.equal(result.objects,before);
    assert.equal(result.coldMemory.geometries,result.warmMemory.geometries-1);
    assert.equal(result.coldMemory.textures,result.warmMemory.textures);
    assert.equal(result.error,0);
    assert.deepEqual(errors,[]);
  }
}
(async()=>{
  const cfg=await(await fetch(root+"/api/config")).json();
  assert.ok(cfg.demo_mode&&cfg.temporary_data);
  if(proof)fs.mkdirSync(proof,{recursive:true});
  const browser=await chromium.launch({channel:"chrome",args:["--mute-audio"]});
  try{
    await exercise(await browser.newPage({viewport:{width:1440,height:900}}));
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
